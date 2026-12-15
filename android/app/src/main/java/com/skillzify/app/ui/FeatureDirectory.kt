package com.skillzify.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import androidx.navigation.NavController
import com.skillzify.app.AppViewModel

private data class Destination(val route: String, val title: String, val detail: String)

private val tools = listOf(
    Destination("dashboard", "Today", "Dashboard, progress and daily activities"),
    Destination("learn", "Learn Python", "Lessons, quizzes and challenges"),
    Destination("paths", "Learning paths", "Guided tracks and custom AI plans"),
    Destination("review", "Review", "Spaced recall and daily XP"),
    Destination("placement", "Placement test", "Find your starting point"),
    Destination("map", "Concept map", "Explore the learning journey"),
    Destination("practice", "Practice", "Exercises, hints and solutions"),
    Destination("compiler", "Code Studio", "Python editor, terminal and AI assistance"),
    Destination("flowchart", "Flowchart Lab", "Visualize an algorithm"),
    Destination("projects", "Projects", "Build with milestones"),
    Destination("reference", "Python reference", "Syntax, examples and categories"),
    Destination("interview", "AI interview", "Mock interviews and feedback"),
    Destination("community", "Community", "Questions, answers and showcase"),
    Destination("leaderboard", "Leaderboard", "Community rankings"),
    Destination("passport", "Skill Passport", "Achievements and certificates"),
    Destination("you", "Profile", "Account, appearance and preferences")
)

private val web = mapOf(
    "interview" to "Live voice interview",
    "about" to "About Skillzify",
    "contact" to "Contact and support",
    "privacy" to "Privacy policy",
    "terms" to "Terms of use"
)

@Composable
fun BrowserButton(label: String, page: String) {
    val handler = LocalUriHandler.current
    var failed by remember(page) { mutableStateOf(false) }
    val url = "https://skillzify.me/pages/$page.html"
    OutlinedButton(onClick = { failed = runCatching { handler.openUri(url) }.isFailure }) {
        Text(label)
    }
    if (failed) Text("Open this address in a browser: $url")
}

@Composable
fun FeatureDirectory(vm: AppViewModel, nav: NavController) {
    var query by rememberSaveable { mutableStateOf("") }
    val catalog = remember(vm.catalog, vm.allPaths) {
        vm.catalog.lessons.map { Destination("lesson/" + it.id, it.title, "Lesson") } +
            vm.exercises.map { Destination("exercise/" + it.id, it.title, "Exercise · " + it.topic) } +
            vm.projects.map { Destination("project/" + it.id, it.title, "Project") } +
            vm.allPaths.map { Destination("path/" + it.id, it.title, "Learning path") }
    }
    val term = query.trim()
    val entries = tools +
        (if (vm.isAdminConfirmed) listOf(Destination("admin", "Admin", "Site and usage controls")) else emptyList()) +
        (if (term.isEmpty()) emptyList() else catalog)
    val matches = entries.filter { (it.title + " " + it.detail).contains(term, true) }
    val links = web.filterValues { it.contains(term, true) }
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
        ScreenHeader("All features", onBack = { nav.popBackStack() })
        OutlinedTextField(value = query, onValueChange = { query = it }, singleLine = true,
            label = { Text("Search tools and learning content") }, modifier = Modifier.fillMaxWidth())
        LazyColumn(Modifier.weight(1f).padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (matches.isEmpty() && links.isEmpty()) item { Text("No results. Try a topic such as loops.") }
            items(matches, key = { it.route }) { item ->
                WebCard(onClick = { nav.navigate(item.route) { launchSingleTop = true } }) {
                    Column(Modifier.fillMaxWidth().padding(14.dp)) {
                        Text(item.title, style = MaterialTheme.typography.titleMedium)
                        Text(item.detail, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            if (links.isNotEmpty()) item {
                Text("On the web", style = MaterialTheme.typography.titleMedium)
                Text("Opens your browser. You may need to sign in separately.")
            }
            links.forEach { (page, label) -> item { BrowserButton("$label ↗", page) } }
            item { Spacer(Modifier.height(16.dp)) }
        }
    }
}
