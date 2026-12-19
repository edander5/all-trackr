from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta, timezone as utc
from decimal import Decimal
from statistics import mean
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import and_, select

from app.core.auth import CurrentUser, Database
from app.models.exercise import Exercise
from app.models.workout import WorkoutExercise, WorkoutSession, WorkoutSet

router = APIRouter(prefix="/workout-stats", tags=["Workout Stats"])
Range = Literal["7d", "30d", "90d", "all", "custom"]
RecordType = Literal["weight", "weight_5", "weight_8", "weight_10", "estimated_1rm",
                     "volume", "max_reps", "total_reps"]


class Window(BaseModel):
    start_date: date | None
    end_date: date
    timezone: str


class Record(BaseModel):
    exercise_id: int
    exercise_name: str
    record_type: RecordType
    value: float
    unit: str
    workout_id: int
    completed_at: datetime
    date: date
    baseline: bool
    set_id: int | None = None
    weight: float | None = None
    reps: int
    set_count: int | None = None
    rep_target: int | None = None
    avg_reps_at_weight: float | None = None

    @property
    def counts_as_pr(self) -> bool:
        return not self.baseline or self.record_type == "weight"


class Performance(BaseModel):
    workout_id: int
    workout_name: str
    completed_at: datetime
    date: date
    workout_exercise_id: int
    exercise_id: int
    set_count: int
    total_reps: int
    max_reps: int
    avg_reps: float
    max_weight: float
    avg_weight: float
    volume: float
    estimated_1rm: float | None


class Muscle(BaseModel):
    muscle_group: str
    workout_count: int
    workouts_per_week: float | None
    last_trained: date
    days_since: int


class Overview(BaseModel):
    window: Window
    workout_count: int
    workouts_per_week: float | None
    avg_duration_seconds: float | None
    avg_exercises_per_workout: float | None
    avg_sets_per_workout: float | None
    avg_reps_per_set: float | None
    avg_reps_per_workout: float | None
    avg_sets_per_exercise: float | None
    pr_count: int
    muscle_groups: list[Muscle]


class Records(BaseModel):
    window: Window
    items: list[Record]
    total: int


class ExerciseSummary(BaseModel):
    workout_count: int
    max_weight: float | None
    avg_weight: float | None
    avg_reps: float | None
    avg_sets_per_workout: float | None
    avg_reps_per_workout: float | None
    avg_volume_per_workout: float | None
    estimated_1rm: float | None
    last_performed: date | None


class ExerciseStats(BaseModel):
    window: Window
    exercise_id: int
    exercise_name: str
    equipment: str | None
    summary: ExerciseSummary
    performances: list[Performance]
    latest: Performance | None
    previous: Performance | None
    change: dict[str, float]


class Bucket(BaseModel):
    start_date: date
    workout_count: int
    avg_duration_seconds: float | None


class Activity(BaseModel):
    window: Window
    workouts_per_week: float | None
    weeks: list[Bucket]
    months: list[Bucket]
    active_days: dict[date, int]
    current_streak: int
    longest_streak: int
    muscle_groups: list[Muscle]


class WorkoutStats(BaseModel):
    workout_id: int
    duration_seconds: float | None
    exercise_count: int
    set_count: int
    rep_count: int
    avg_reps: float | None
    muscle_groups: list[str]
    exercises: list[Performance]
    records: list[Record]


def aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=utc.utc)


def ratio(total, count):
    return total / count if count else None


def average(values):
    values = [value for value in values if value is not None]
    return mean(values) if values else None


def monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


class History:
    def __init__(self, db: Database, user: CurrentUser, range: Range = "30d", timezone: str = "UTC",
                 start_date: date | None = None, end_date: date | None = None,
                 exercise_id: int | None = None):
        try:
            self.zone = ZoneInfo(timezone)
        except (ZoneInfoNotFoundError, ValueError):
            raise HTTPException(422, "Invalid timezone") from None
        today = datetime.now(self.zone).date()
        if range == "custom":
            if not start_date or not end_date or not date.min < start_date <= end_date <= today:
                raise HTTPException(422, "Choose valid custom dates ending no later than today")
        elif start_date or end_date:
            raise HTTPException(422, "Use custom range with explicit dates")
        else:
            end_date = today
            if range != "all":
                start_date = today - timedelta(days=int(range[:-1]) - 1)
        cutoff = datetime.combine(end_date + timedelta(days=1), time.min, self.zone).astimezone(utc.utc)
        entries = WorkoutExercise.workout_session_id == WorkoutSession.id
        if exercise_id is not None:
            entries = and_(entries, WorkoutExercise.exercise_id == exercise_id)
        query = (
            select(WorkoutSession.id, WorkoutSession.name, WorkoutSession.started_at,
                   WorkoutSession.completed_at, WorkoutExercise.id.label("entry_id"),
                   Exercise.id.label("exercise_id"), Exercise.name.label("exercise_name"),
                   Exercise.muscle_group, Exercise.equipment, WorkoutSet.id.label("set_id"),
                   WorkoutSet.weight, WorkoutSet.reps, WorkoutExercise.intervals.any().label("timed"))
            .outerjoin(WorkoutExercise, entries)
            .outerjoin(Exercise, Exercise.id == WorkoutExercise.exercise_id)
            .outerjoin(WorkoutSet, and_(WorkoutSet.workout_exercise_id == WorkoutExercise.id,
                                        WorkoutSet.is_completed.is_(True), WorkoutSet.weight >= 0,
                                        WorkoutSet.reps > 0))
            .where(WorkoutSession.owner_id == user.user_id, WorkoutSession.status == "completed", WorkoutSession.completed_at < cutoff)
            .order_by(WorkoutSession.completed_at, WorkoutSession.id, WorkoutExercise.position,
                      WorkoutSet.set_number)
        )
        if exercise_id is not None:
            query = query.where(WorkoutSet.id.is_not(None))
        self.trained = {}
        self.sessions = {}
        self.entries = defaultdict(list)
        self.days = {}
        for row in db.execute(query):
            self.sessions[row.id] = row
            self.days[row.id] = aware(row.completed_at).astimezone(self.zone).date()
            if row.timed or row.set_id is not None:
                self.trained[row.entry_id] = row
            if row.set_id is not None:
                self.entries[row.entry_id].append(row)
        start_date = start_date or min(self.days.values(), default=None)
        self.window = Window(start_date=start_date, end_date=end_date, timezone=timezone)
        self.selected = {key for key, day in self.days.items() if self.includes(day)}
        self.day_count = (end_date - start_date).days + 1 if start_date else 0

    def includes(self, day):
        return self.window.start_date is not None and self.window.start_date <= day <= self.window.end_date

    def duration(self, key):
        row = self.sessions[key]
        seconds = (aware(row.completed_at) - aware(row.started_at)).total_seconds()
        return seconds if seconds >= 0 else None

    def groups(self):
        trained = defaultdict(set)
        for row in self.trained.values():
            trained[row.muscle_group].add(row.id)
        result = []
        for group, ids in trained.items():
            last = max(self.days[key] for key in ids)
            count = len(ids & self.selected)
            result.append(Muscle(muscle_group=group, workout_count=count,
                                 workouts_per_week=ratio(count * 7, self.day_count),
                                 last_trained=last, days_since=(self.window.end_date - last).days))
        return sorted(result, key=lambda row: (-row.workout_count, row.muscle_group))

    def performance(self, rows):
        first = rows[0]
        estimates = [value for row in rows if (value := estimate(row)) is not None]
        return Performance(
            workout_id=first.id, workout_name=first.name, exercise_id=first.exercise_id,
            workout_exercise_id=first.entry_id, completed_at=aware(first.completed_at),
            date=self.days[first.id], set_count=len(rows), total_reps=sum(row.reps for row in rows),
            max_reps=max(row.reps for row in rows), avg_reps=mean(row.reps for row in rows),
            max_weight=max(row.weight for row in rows), avg_weight=mean(row.weight for row in rows),
            volume=volume(rows), estimated_1rm=max(estimates, default=None),
        )

    def records(self):
        best = {}
        for rows in self.entries.values():
            first = rows[0]
            candidates = {}

            def offer(kind, value, unit, row=None, target=None):
                if kind not in candidates or value > candidates[kind][0]:
                    candidates[kind] = (value, unit, row, target)

            total = sum(row.reps for row in rows)
            offer("total_reps", total, "reps")
            for row in rows:
                offer("max_reps", row.reps, "reps", row)
                if row.weight > 0:
                    offer("weight", row.weight, "lb", row)
                    if row.reps in (5, 8, 10):
                        offer(f"weight_{row.reps}", row.weight, "lb", row, row.reps)
                estimated = estimate(row)
                if estimated is not None:
                    offer("estimated_1rm", estimated, "lb", row)
            if (load := volume(rows)) > 0:
                offer("volume", load, "lb × reps")

            for kind, (value, unit, row, target) in candidates.items():
                key = (first.exercise_id, kind)
                baseline = key not in best
                if baseline or value > best[key]:
                    best[key] = value
                    yield Record(
                        exercise_id=first.exercise_id, exercise_name=first.exercise_name,
                        record_type=kind, value=value, unit=unit, workout_id=first.id,
                        completed_at=aware(first.completed_at), date=self.days[first.id], baseline=baseline,
                        set_id=row.set_id if row else None, weight=row.weight if row else None,
                        reps=row.reps if row else total, set_count=None if row else len(rows), rep_target=target,
                        avg_reps_at_weight=(mean(item.reps for item in rows if item.weight == value)
                                            if kind == "weight" else None),
                    )


def volume(rows):
    return sum(row.weight * row.reps for row in rows)


def estimate(row):
    if row.equipment == "Bodyweight" or row.weight <= 0 or row.reps > 10:
        return None
    return row.weight if row.reps == 1 else row.weight * (1 + Decimal(row.reps) / 30)


@router.get("/overview", response_model=Overview)
def overview(history: Annotated[History, Depends()]):
    entries = [rows for rows in history.entries.values() if rows[0].id in history.selected]
    sets = sum(map(len, entries))
    reps = sum(row.reps for rows in entries for row in rows)
    count = len(history.selected)
    return Overview(
        window=history.window, workout_count=count, workouts_per_week=ratio(count * 7, history.day_count),
        avg_duration_seconds=average(history.duration(key) for key in history.selected),
        avg_exercises_per_workout=ratio(sum(r.id in history.selected for r in history.trained.values()), count), avg_sets_per_workout=ratio(sets, count),
        avg_reps_per_set=ratio(reps, sets), avg_reps_per_workout=ratio(reps, count),
        avg_sets_per_exercise=ratio(sets, len(entries)),
        pr_count=sum(record.counts_as_pr and history.includes(record.date) for record in history.records()),
        muscle_groups=[group for group in history.groups() if group.workout_count],
    )


@router.get("/records", response_model=Records)
def records(history: Annotated[History, Depends()], view: Literal["best", "history"] = "best",
            record_type: RecordType | None = None, offset: Annotated[int, Query(ge=0)] = 0,
            limit: Annotated[int, Query(ge=1, le=100)] = 50):
    items = [record for record in history.records() if not record_type or record.record_type == record_type]
    if view == "best":
        items = list({(item.exercise_id, item.record_type): item for item in items}.values())
    else:
        items = [item for item in items if history.includes(item.date)]
    items.sort(key=lambda item: (item.completed_at, item.workout_id, item.exercise_id, item.record_type),
               reverse=True)
    return Records(window=history.window, items=items[offset:offset + limit], total=len(items))


METRICS = ("max_weight", "avg_weight", "max_reps", "avg_reps", "total_reps", "volume", "estimated_1rm")


@router.get("/exercises/{exercise_id}", response_model=ExerciseStats)
def exercise_stats(exercise_id: int, db: Database, user: CurrentUser, history: Annotated[History, Depends()]):
    exercise = db.scalar(select(Exercise).where(Exercise.id == exercise_id, Exercise.owner_id == user.user_id))
    if exercise is None:
        raise HTTPException(404, "Exercise not found")
    entries = [rows for rows in history.entries.values() if rows[0].id in history.selected]
    points = [history.performance(rows) for rows in entries]
    sets = [row for rows in entries for row in rows]
    count = len(points)
    change = {}
    for metric in METRICS:
        values = [getattr(point, metric) for point in points if getattr(point, metric) is not None]
        if len(values) >= 2:
            change[metric] = values[-1] - values[0]
    return ExerciseStats(
        window=history.window, exercise_id=exercise.id, exercise_name=exercise.name,
        equipment=exercise.equipment, performances=points, change=change,
        latest=points[-1] if points else None, previous=points[-2] if count >= 2 else None,
        summary=ExerciseSummary(
            workout_count=count, max_weight=max((point.max_weight for point in points), default=None),
            avg_weight=average(row.weight for row in sets), avg_reps=average(row.reps for row in sets),
            avg_sets_per_workout=ratio(len(sets), count),
            avg_reps_per_workout=average(point.total_reps for point in points),
            avg_volume_per_workout=average(point.volume for point in points),
            estimated_1rm=max((point.estimated_1rm for point in points if point.estimated_1rm is not None),
                              default=None),
            last_performed=points[-1].date if points else None,
        ),
    )


@router.get("/activity", response_model=Activity)
def activity(history: Annotated[History, Depends()]):
    days = Counter(history.days[key] for key in history.selected)

    def buckets(start, advance):
        groups = defaultdict(list)
        for key in history.selected:
            groups[start(history.days[key])].append(key)
        day = history.window.start_date
        if day is None:
            return []
        result = []
        day = start(day)
        while day <= history.window.end_date:
            ids = groups[day]
            result.append(Bucket(start_date=day, workout_count=len(ids),
                                 avg_duration_seconds=average(history.duration(key) for key in ids)))
            day = advance(day)
        return result

    week = timedelta(days=7)
    weeks = buckets(monday, lambda day: day + week)
    months = buckets(lambda day: day.replace(day=1), lambda day: (day + timedelta(days=32)).replace(day=1))
    run = longest = 0
    for bucket in weeks:
        run = run + 1 if bucket.workout_count else 0
        longest = max(longest, run)
    active_weeks = {monday(day) for day in history.days.values()}
    day = monday(history.window.end_date)
    if day not in active_weeks and history.window.end_date.weekday() != 6:
        day -= week
    current = 0
    while day in active_weeks:
        current += 1
        day -= week
    return Activity(window=history.window, workouts_per_week=ratio(len(history.selected) * 7, history.day_count),
                    weeks=weeks, months=months, active_days=days, current_streak=current,
                    longest_streak=longest, muscle_groups=history.groups())


@router.get("/workouts/{workout_id}", response_model=WorkoutStats)
def workout_stats(workout_id: int, db: Database, user: CurrentUser, timezone: str = "UTC"):
    history = History(db, user, range="all", timezone=timezone)
    if workout_id not in history.sessions:
        raise HTTPException(404, "Completed workout not found")
    entries = [rows for rows in history.entries.values() if rows[0].id == workout_id]
    points = [history.performance(rows) for rows in entries]
    sets = sum(point.set_count for point in points)
    reps = sum(point.total_reps for point in points)
    trained = [r for r in history.trained.values() if r.id == workout_id]
    return WorkoutStats(
        workout_id=workout_id, duration_seconds=history.duration(workout_id), exercise_count=len(trained),
        set_count=sets, rep_count=reps, avg_reps=ratio(reps, sets),
        muscle_groups=sorted({r.muscle_group for r in trained}), exercises=points,
        records=[row for row in history.records() if row.workout_id == workout_id and row.counts_as_pr],
    )
