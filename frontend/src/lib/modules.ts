import type { IconName } from '@/components/icons'

export type TrackerModule = {
  path: string
  title: string
  description: string
  icon: IconName
  placeholder: boolean
}

export const modules = [
  { path: '/workouts', title: 'Workouts', description: 'Log workouts and manage your exercise library.', icon: 'dumbbell', placeholder: false },
  { path: '/golf', title: 'Golf', description: 'Scorecards for 9- and 18-hole rounds.', icon: 'flag', placeholder: false },
  { path: '/nutrition', title: 'Nutrition', description: 'Meals, daily calories, and macronutrients.', icon: 'utensils', placeholder: true },
  { path: '/drinks', title: 'Drinks', description: 'Alcoholic drinks, quantities, and calories.', icon: 'wine', placeholder: true },
  { path: '/betting', title: 'Betting', description: 'Wagers, stakes, payouts, and profitability.', icon: 'ticket', placeholder: true },
] satisfies TrackerModule[]
