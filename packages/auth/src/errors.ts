import type { SignInIssue } from '@viewpass/shared'

export class AuthError extends Error {
  constructor(readonly issue: SignInIssue) {
    super(issue)
  }
}
