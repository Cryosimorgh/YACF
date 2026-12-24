// Package interact provides a synchronous user-input bridge so a tool
// (e.g. the "clarify" tool) can block mid-run until the user answers in the
// GUI, then return that answer as the tool result.
package interact

// msg pairs a blocking ask with its reply channel.
type msg struct {
	q     string
	reply chan string
}

// Bridge lets a tool block on a user question while the GUI supplies the
// answer. One Bridge is shared by one live run.
type Bridge struct {
	ch     chan msg
	closed chan struct{}
}

// New creates a ready-to-use Bridge.
func New() *Bridge {
	return &Bridge{
		ch:     make(chan msg, 8),
		closed: make(chan struct{}),
	}
}

// Ask blocks until Respond delivers an answer, returning it. If the Bridge
// is closed first, it returns an error message so the tool reports cleanly
// instead of hanging.
func (b *Bridge) Ask(question string) string {
	m := msg{q: question, reply: make(chan string, 1)}
	select {
	case b.ch <- m:
		select {
		case ans := <-m.reply:
			return ans
		case <-b.closed:
			return "(session stopped before the user answered)"
		}
	case <-b.closed:
		return "(session stopped before the user answered)"
	}
}

// Respond delivers an answer to the currently blocking Ask (or drops it when
// none is pending). Safe to call from another goroutine (the GUI handler).
func (b *Bridge) Respond(answer string) {
	select {
	case m := <-b.ch:
		m.reply <- answer
	default:
		// No pending question; ignore.
	}
}

// Close releases any blocked Ask.
func (b *Bridge) Close() {
	select {
	case <-b.closed:
	default:
		close(b.closed)
	}
}
