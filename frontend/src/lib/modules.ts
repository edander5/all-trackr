import type { IconName } from '@/components/icons'

export type TrackerModule = {
  path: string
  title: string
  description: string
  icon: IconName
  placeholder: boolean
  visible: boolean
}

const modules = [
  { path: '/workouts', title: 'Workouts', description: 'Log workouts and manage your exercise library.', icon: 'dumbbell', placeholder: false, visible: true },
  { path: '/golf', title: 'Golf', description: 'Scorecards for 9- and 18-hole rounds.', icon: 'flag', placeholder: true, visible: false },
  { path: '/nutrition', title: 'Nutrition', description: 'Meals, daily calories, and macronutrients.', icon: 'utensils', placeholder: true, visible: false },
  { path: '/drinks', title: 'Drinks', description: 'Alcoholic drinks, quantities, and calories.', icon: 'wine', placeholder: true, visible: false },
  { path: '/betting', title: 'Betting', description: 'Wagers, stakes, payouts, and profitability.', icon: 'ticket', placeholder: true, visible: false },
] satisfies TrackerModule[]

export const visibleModules = modules.filter(({ visible }) => visible)
export const hiddenModules = modules.filter(({ visible }) => !visible)
