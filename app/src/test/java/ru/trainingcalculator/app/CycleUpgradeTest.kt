package ru.trainingcalculator.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CycleUpgradeTest {
    @Test fun candidateKeepsDiaryPackageAndUpgradesProductBaseline() {
        assertEquals("ru.trainingcalculator.app", BuildConfig.APPLICATION_ID)
        assertTrue(BuildConfig.VERSION_CODE > 30)
    }
}
