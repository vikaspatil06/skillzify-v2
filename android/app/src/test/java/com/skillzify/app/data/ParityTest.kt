package com.skillzify.app.data

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ParityTest {
    private val a = XpLedger(110, log = mapOf("lesson:a" to 10))
    private val b = XpLedger(110, log = mapOf("exercise:b" to 10))

    @Test fun separateAwards() = assertEquals(120, a.merge(b).total)
    @Test fun migrationOrders() {
        val records = listOf(a, b, XpLedger(100))
        for (x in records) for (y in records - x) {
            val z = (records - x - y).single()
            assertEquals(120, x.merge(y).merge(z).total)
            assertEquals(120, x.merge(y.merge(z)).total)
        }
    }
    @Test fun scalarMigration() = assertEquals(2044, XpLedger(2044).merge(XpLedger(1900)).base)
    @Test fun scalarIncludesOldAwards() = assertEquals(130, a.merge(b).merge(XpLedger(150)).base)
    @Test fun largerGainWins() = assertEquals(115, a.merge(XpLedger(100).award("lesson:a", 15)).total)
    @Test fun dailyReview() {
        val today = a.award("review:a:2026-12-15", 5)
        assertEquals(today, today.award("review:a:2026-12-15", 5))
        assertEquals(120, today.award("review:a:2026-12-16", 5).total)
    }
    @Test fun repeatSync() = assertEquals(a.merge(b), a.merge(b).merge(a))
    @Test fun invalidEntries() = assertTrue(XpLedger.read(0, 0, mapOf("a" to -1, "b" to "bad")).log.isEmpty())
    @Test fun syncedPlans() {
        val lesson = Lesson("a", "t", "Intro", "", emptyList(), "", emptyList(),
            Challenge("predict", "", null, emptyList(), 0, emptyList(), null))
        val steps = listOf("missing", "a", "a").map { mapOf("lessonId" to it, "why" to "Learn basics") }
        val plans = CustomPaths(listOf(mapOf("id" to "custom-1", "title" to "Plan", "steps" to steps)), 123L)
        val saved = CustomPaths.decode(JSONObject(plans.document()).toString())
        val path = saved.asPaths(Catalog(emptyList(), emptyList(), listOf(lesson))).single()
        assertEquals("a", path.steps.single().ref)
        assertEquals("Learn basics", path.steps.single().why)
        val removed = saved.edited(emptyList())
        assertTrue(removed.updatedAt > saved.updatedAt)
        assertEquals(removed, CustomPaths.parse(removed.document()))
        assertEquals(0L, CustomPaths.parse(mapOf("definitions" to false, "updatedAt" to 500)).updatedAt)
    }
}
