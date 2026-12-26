package ai.rimeforge.remote

import org.junit.Assert.*
import org.junit.Test

class MarkdownEditingTest {
    private fun next(input: String): String {
        val edit=MarkdownEditing.continuation(input,input.lastIndex) ?: return input
        return input.replaceRange(edit.start,edit.end,edit.replacement)
    }

    @Test fun continuesBothNumberedStyles() {
        assertEquals("1) first\n2) ",next("1) first\n"))
        assertEquals("9. ninth\n10. ",next("9. ninth\n"))
        assertEquals("  03) task\n  04) ",next("  03) task\n"))
    }

    @Test fun continuesNestedBulletsTasksAndQuotes() {
        assertEquals("  + next\n  + ",next("  + next\n"))
        assertEquals("- [x] done\n- [ ] ",next("- [x] done\n"))
        assertEquals("* [ ] todo\n* [ ] ",next("* [ ] todo\n"))
        assertEquals(">> quote\n>> ",next(">> quote\n"))
    }

    @Test fun emptyItemsEndTheList() {
        assertEquals("1. item\n",next("1. item\n2. \n"))
        assertEquals("",next("- [ ] \n"))
        assertEquals("",next("> \n"))
    }

    @Test fun noListInsertionInCodeOrMidLine() {
        assertEquals("```python\n1) code\n",next("```python\n1) code\n"))
        assertEquals("~~~\n- code\n",next("~~~\n- code\n"))
        assertEquals("```\n```\n1. a\n2. ",next("```\n```\n1. a\n"))
        assertNull(MarkdownEditing.continuation("1. a\nbc",4))
        assertEquals("plain text\n",next("plain text\n"))
    }

    @Test fun formattingPreservesSelectionAndNumbersMultipleLines() {
        val edit=MarkdownEditing.wrap("hello world",6,11,"**","**")
        assertEquals("hello **world**","hello world".replaceRange(edit.start,edit.end,edit.replacement))
        assertEquals(8,edit.selectionStart)
        assertEquals(13,edit.selectionEnd)
        assertEquals("1. a\n2. b",MarkdownEditing.prefixLines("a\nb",0,3,"1. ").replacement)
        val block=MarkdownEditing.insertBlock("abc",1,1,"```\n\n```",4)
        assertEquals("\n\n```\n\n```\n\n",block.replacement)
        assertEquals(7,block.selectionStart)
    }
}
