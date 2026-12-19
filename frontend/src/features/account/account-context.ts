import { createContext, useContext } from 'react'

export type Account = {
  user_id: number
  email: string
  is_owner: boolean
  context: string
  expires_at: number
  server_time: number
}

export const AccountContext = createContext<Account | null>(null)

export function useAccount() {
  const account = useContext(AccountContext)
  if (!account) throw new Error('Sign in to access your account.')
  return account
}
