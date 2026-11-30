import type { IconName } from '@/components/icons'

export type TrackerModule = {
  path: string
  title: string
  description: string
  icon: IconName
}

export const modules = [
  { path: '/workouts', title: 'Workouts', description: 'Exercises, sets, reps, and workout history.', icon: 'dumbbell' },
  { path: '/nutrition', title: 'Nutrition', description: 'Meals, daily calories, and macronutrients.', icon: 'utensils' },
  { path: '/drinks', title: 'Drinks', description: 'Alcoholic drinks, quantities, and calories.', icon: 'wine' },
  { path: '/betting', title: 'Betting', description: 'Wagers, stakes, payouts, and profitability.', icon: 'ticket' },
] satisfies TrackerModule[]
