package com.skillzify.app.data

/** Same award IDs, scalar migration and max-per-award union as web sync.js. */
data class XpLedger(val total: Int, val base: Int = 0, val log: Map<String, Int> = emptyMap()) {
    private fun impliedBase() = if (log.isEmpty()) base else maxOf(base, total - log.values.sum(), 0)

    fun merge(other: XpLedger): XpLedger {
        val union = log.toMutableMap()
        other.log.forEach { (id, value) -> union[id] = maxOf(union[id] ?: 0, value) }
        val sum = union.values.sum()
        val xp = maxOf(total, other.total, maxOf(impliedBase(), other.impliedBase()) + sum)
        return XpLedger(xp, xp - sum, union)
    }

    fun award(id: String, amount: Int): XpLedger {
        val previous = log[id] ?: 0
        if (amount <= previous) return this
        return XpLedger(total + (amount - previous), impliedBase(), log + (id to amount))
    }

    companion object {
        fun read(total: Int, base: Int, entries: Map<*, *>?): XpLedger {
            val log = mutableMapOf<String, Int>()
            entries?.forEach { (key, raw) ->
                val value = (raw as? Number)?.toInt() ?: 0
                if (key is String && key.isNotBlank() && value > 0) log[key] = value
            }
            return XpLedger(total, base, log)
        }
    }
}
