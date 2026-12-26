package cv.app

import cv.core.AccountState

internal enum class OnboardingDestination { CHECKING, SIGN_IN, WORKSPACE, DELETION_RECOVERY }

// Only the provider's cached/current identity may unlock local work. No Boolean or client balance is an identity.
internal fun onboardingDestination(state: AccountState, deletionPending: Boolean): OnboardingDestination =
    when (state) {
        AccountState.Unknown -> OnboardingDestination.CHECKING
        is AccountState.SignedIn -> if (state.account.id.isBlank()) OnboardingDestination.SIGN_IN
            else if (deletionPending) OnboardingDestination.DELETION_RECOVERY else OnboardingDestination.WORKSPACE
        AccountState.SignedOut, is AccountState.Failed -> OnboardingDestination.SIGN_IN
    }
