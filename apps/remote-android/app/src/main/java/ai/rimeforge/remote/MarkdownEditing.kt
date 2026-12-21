package ai.rimeforge.remote

/** Pure Markdown editing rules shared by toolbar actions and the IME newline watcher. */
internal object MarkdownEditing {
    data class Edit(val start: Int, val end: Int, val replacement: String, val selectionStart: Int, val selectionEnd: Int = selectionStart)

    private val marker = Regex("^([ \\t]*)(?:(\\d{1,9})([.)])[ \\t]+|([-+*])[ \\t]+(?:\\[([ xX])\\](?:[ \\t]+|$))?|((?:>[ \\t]*)+))")
    private val fence = Regex("^ {0,3}(`{3,}|~{3,})(.*)$")

    fun continuation(value: String, newline: Int): Edit? {
        if (newline !in value.indices || value[newline] != '\n') return null
        val start = value.lastIndexOf('\n', newline - 1) + 1
        val line = value.substring(start, newline)
        // Do not change source code or copy/pasted multiline text.
        if (insideFence(value.substring(0, start)) || fence.matches(line)) return null
        // Splitting in the middle of a line should remain a normal newline.
        if (newline + 1 < value.length && value[newline + 1] != '\n') return null
        val match = marker.find(line)
        if (match == null) {
            val indentation = line.takeWhile { it == ' ' || it == '\t' }
            return if (indentation.isNotEmpty() && line.isNotBlank())
                Edit(newline + 1, newline + 1, indentation, newline + 1 + indentation.length) else null
        }
        val indent = match.groupValues[1]
        if (line.substring(match.range.last + 1).isBlank()) {
            // The second Enter leaves the list rather than creating another empty item.
            return Edit(start, newline + 1, "", start)
        }
        val prefix = when {
            match.groupValues[2].isNotEmpty() -> {
                val n = match.groupValues[2].toInt()
                if (n == 999999999) return null
                (n + 1).toString().padStart(match.groupValues[2].length, '0') + match.groupValues[3] + " "
            }
            match.groupValues[4].isNotEmpty() -> match.groupValues[4] + if (match.groupValues[5].isNotEmpty()) " [ ] " else " "
            else -> match.groupValues[6].trimEnd() + " "
        }
        val insertion = indent + prefix
        return Edit(newline + 1, newline + 1, insertion, newline + 1 + insertion.length)
    }

    private fun insideFence(before: String): Boolean {
        var open = ""
        for (line in before.lineSequence()) {
            val m = fence.matchEntire(line) ?: continue
            val token = m.groupValues[1]
            if (open.isEmpty()) open = token
            else if (token[0] == open[0] && token.length >= open.length && m.groupValues[2].isBlank()) open = ""
        }
        return open.isNotEmpty()
    }

    fun wrap(value: String, start: Int, end: Int, left: String, right: String): Edit {
        val replacement = left + value.substring(start, end) + right
        return Edit(start, end, replacement, start + left.length, start + left.length + end - start)
    }

    fun prefixLines(value: String, start: Int, end: Int, prefix: String): Edit {
        val from = value.lastIndexOf('\n', start - 1) + 1
        val replacement = value.substring(from, end).split('\n').mapIndexed { index, line ->
            (if (prefix == "1. ") "${index + 1}. " else if (prefix == "1) ") "${index + 1}) " else prefix) + line
        }.joinToString("\n")
        return Edit(from, end, replacement, from + replacement.length)
    }

    fun insertBlock(value: String, start: Int, end: Int, block: String, cursor: Int): Edit {
        val before = if (start > 0 && value[start - 1] != '\n') "\n\n" else ""
        val after = if (end < value.length && value[end] != '\n') "\n\n" else ""
        return Edit(start, end, before + block + after, start + before.length + cursor)
    }
}
