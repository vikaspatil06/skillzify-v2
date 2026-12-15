package com.skillzify.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.navigation.NavController
import com.skillzify.app.AppViewModel
import com.skillzify.app.data.AiRepository
import kotlinx.coroutines.launch

@Composable
fun PlanBuilder(vm: AppViewModel, nav: NavController) {
    val scope = rememberCoroutineScope()
    var goal by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var draft by remember { mutableStateOf<Map<String, Any>?>(null) }
    val lessons = remember(vm.catalog) { vm.catalog.lessons.associateBy { it.id } }
    WebCard {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Build my path", style = MaterialTheme.typography.titleMedium)
            OutlinedTextField(value = goal, onValueChange = {
                goal = it.take(240)
                draft = null
                error = ""
            }, enabled = !busy, label = { Text("What do you want to build?") },
                modifier = Modifier.fillMaxWidth(), maxLines = 3)
            Button(enabled = !busy && goal.isNotBlank(), onClick = {
                busy = true
                error = ""
                draft = null
                val uid = vm.firebaseUser.value?.uid
                scope.launch {
                    try {
                        // Keep every allowed lesson ID and project inside the API's 8,000 character cap.
                        val header = "GOAL: " + goal.trim() + "\n\nLESSONS:\n"
                        val footer = "\n\nPROJECTS:\n" + vm.projects.joinToString("\n") { it.title }
                        val budget = (8000 - header.length - footer.length) / lessons.size.coerceAtLeast(1)
                        val prompt = header + lessons.values.joinToString("\n") {
                            it.id + " " + it.title.take((budget - it.id.length - 2).coerceAtLeast(0))
                        } + footer
                        val result = AiRepository.askJson(code = prompt, mode = "path")
                        val data = result.getOrNull()
                        if (data == null) {
                            error = result.exceptionOrNull()?.message ?: "Unable to build a path. Please retry."
                            return@launch
                        }
                        if (uid == null || uid != vm.firebaseUser.value?.uid) return@launch
                        val raw = data.optJSONArray("steps")
                        val steps = (0 until (raw?.length() ?: 0)).mapNotNull { i ->
                            val step = raw?.optJSONObject(i) ?: return@mapNotNull null
                            val id = step.optString("lessonId")
                            if (id !in lessons) return@mapNotNull null
                            mapOf("lessonId" to id, "why" to step.optString("why").take(280))
                        }.distinctBy { it["lessonId"] }.take(15)
                        if (steps.isEmpty()) {
                            error = "No matching lessons. Try a more specific goal."
                            return@launch
                        }
                        val project = vm.projects.find { it.title.equals(data.optString("project"), true) }
                        val now = System.currentTimeMillis()
                        draft = mapOf("id" to "custom-$now-${java.util.UUID.randomUUID()}",
                            "title" to data.optString("title").ifBlank { goal }.take(120),
                            "steps" to steps, "project" to (project?.title ?: ""), "at" to now)
                    } finally {
                        busy = false
                    }
                }
            }) { Text(if (busy) "Building…" else "Generate with AI") }
            if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            draft?.let { plan ->
                Text(plan["title"].toString(), style = MaterialTheme.typography.titleMedium)
                (plan["steps"] as List<*>).forEachIndexed { index, item ->
                    val step = item as Map<*, *>
                    Text("${index + 1}. " + lessons[step["lessonId"] as String]?.title)
                    Text(step["why"].toString(), style = MaterialTheme.typography.bodySmall)
                }
                if (plan["project"] != "") Text("Project: " + plan["project"])
                Button(onClick = {
                    vm.savePlan(plan)
                    draft = null
                    goal = ""
                    nav.navigate("path/" + plan["id"])
                }) { Text("Save and enroll") }
            }
        }
    }
}

@Composable
fun DeletePlan(vm: AppViewModel, nav: NavController, id: String) {
    var confirm by remember { mutableStateOf(false) }
    TextButton(onClick = { confirm = true }) { Text("Delete custom path") }
    if (confirm) AlertDialog(onDismissRequest = { confirm = false },
        title = { Text("Delete this path?") },
        text = { Text("The path will be removed across synced devices. Completed lessons will stay in your progress.") },
        confirmButton = { TextButton(onClick = {
            confirm = false
            vm.removePlan(id)
            nav.popBackStack()
        }) { Text("Delete") } },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancel") } })
}
