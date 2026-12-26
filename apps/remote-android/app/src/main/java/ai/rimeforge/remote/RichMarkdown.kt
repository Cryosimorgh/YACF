package ai.rimeforge.remote

import android.content.Context
import android.net.Uri
import android.view.View
import android.widget.TextView
import io.noties.markwon.AbstractMarkwonPlugin
import io.noties.markwon.LinkResolverDef
import io.noties.markwon.Markwon
import io.noties.markwon.MarkwonConfiguration
import io.noties.markwon.core.MarkwonTheme
import io.noties.markwon.ext.strikethrough.StrikethroughPlugin
import io.noties.markwon.ext.tables.TablePlugin
import io.noties.markwon.ext.tasklist.TaskListPlugin

/** Native spans: no WebView, executable HTML, or new remote message format. */
internal class RichMarkdown(context: Context, foreground: Int, surface: Int, accent: Int, outline: Int) {
    private val density = context.resources.displayMetrics.density
    private fun dp(value: Int) = (value * density).toInt()
    private val renderer = Markwon.builder(context)
        .usePlugin(StrikethroughPlugin.create())
        .usePlugin(TaskListPlugin.create(context))
        .usePlugin(TablePlugin.create(TablePlugin.ThemeConfigure { theme ->
            theme.tableCellPadding(dp(8))
                .tableBorderWidth(dp(1))
                .tableBorderColor(outline)
                .tableHeaderRowBackgroundColor(surface)
        }))
        .usePlugin(object : AbstractMarkwonPlugin() {
            override fun configureTheme(builder: MarkwonTheme.Builder) {
                builder.linkColor(accent)
                    .codeTextColor(foreground)
                    .codeBackgroundColor(surface)
                    .codeBlockTextColor(foreground)
                    .codeBlockBackgroundColor(surface)
                    .codeBlockMargin(dp(10))
                    .blockMargin(dp(22))
                    .listItemColor(accent)
                    .blockQuoteColor(outline)
                    .thematicBreakColor(outline)
            }
            override fun configureConfiguration(builder: MarkwonConfiguration.Builder) {
                builder.linkResolver { view: View, link: String ->
                    // Untrusted model output must not launch arbitrary intent/file schemes.
                    if (Uri.parse(link).scheme?.lowercase() in listOf("https", "http", "mailto")) {
                        LinkResolverDef().resolve(view, link)
                    }
                }
            }
        }).build()

    fun render(view: TextView, source: String) {
        view.setTextIsSelectable(true)
        renderer.setMarkdown(view, source)
        view.movementMethod = android.text.method.LinkMovementMethod.getInstance()
    }
}
