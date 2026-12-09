package ai.rimeforge.remote

import org.junit.Assert.*
import org.junit.Test

class ConnectionRoutingTest {
    @Test fun identicalProjectIdsAreIndependent() {
        val a=ConnectionRouting.key("relay-a","same-project")
        val b=ConnectionRouting.key("relay-b","same-project")
        assertNotEquals(a,b)
        assertEquals("relay-a" to "same-project",ConnectionRouting.parse(a))
        assertEquals("relay-b" to "same-project",ConnectionRouting.parse(b))
    }
    @Test fun instanceIdsAreNotChanged() {
        val key=ConnectionRouting.key("profile","window/instance")
        assertEquals("profile" to "window/instance",ConnectionRouting.parse(key))
    }
    @Test fun malformedIdsAreRejected() {
        for(key in listOf("","project","/project","profile/")){
            try { ConnectionRouting.parse(key);fail("Accepted "+key) }
            catch(_:IllegalArgumentException){}
        }
    }
}
