package com.skillzify.app.data

import org.json.JSONArray
import org.json.JSONObject

// Web customPaths is one last-write-wins list. A timestamped empty list means delete all.
data class CustomPaths(val definitions: List<Map<String, Any>>, val updatedAt: Long) {
    fun document() = mapOf("definitions" to definitions, "updatedAt" to updatedAt)

    fun edited(items: List<Map<String, Any>>) =
        CustomPaths(items, maxOf(System.currentTimeMillis(), updatedAt + 1))

    fun asPaths(catalog: Catalog): List<LearnPath> {
        val lessons = catalog.lessons.associateBy { it.id }
        return definitions.mapNotNull { item ->
            val id = item["id"] as? String ?: return@mapNotNull null
            if (!id.matches(Regex("custom-[A-Za-z0-9_-]+"))) return@mapNotNull null
            val steps = (item["steps"] as? List<*>).orEmpty().mapNotNull step@{ raw ->
                val step = raw as? Map<*, *> ?: return@step null
                val lesson = lessons[step["lessonId"] as? String ?: return@step null] ?: return@step null
                PathStep("lesson", lesson.id, lesson.title, step["why"] as? String ?: "")
            }.distinctBy { it.ref }.take(15)
            if (steps.isEmpty()) return@mapNotNull null
            val project = item["project"] as? String ?: ""
            LearnPath(id, item["title"] as? String ?: "Custom path",
                project.ifBlank { "Your personal learning plan" }, "✨", steps)
        }.distinctBy { it.id }
    }

    companion object {
        fun parse(raw: Any?): CustomPaths {
            val doc = raw as? Map<*, *>
            val list = (doc?.get("definitions") ?: raw) as? List<*> ?: return CustomPaths(emptyList(), 0)
            val items = list.filterIsInstance<Map<*, *>>().filter {
                !(it["id"] as? String).isNullOrBlank()
            }.map { entry -> entry.entries.associate { it.key.toString() to (it.value ?: "") } }
            val ts = (doc?.get("updatedAt") as? Number)?.toLong() ?: 0L
            return CustomPaths(items, ts)
        }

        private fun unpack(value: Any): Any = when (value) {
            is JSONObject -> value.keys().asSequence().associateWith { unpack(value.get(it)) }
            is JSONArray -> (0 until value.length()).map { unpack(value.get(it)) }
            JSONObject.NULL -> ""
            else -> value
        }

        fun decode(json: String) = runCatching { parse(unpack(JSONObject(json))) }
            .getOrDefault(CustomPaths(emptyList(), 0))
    }
}
