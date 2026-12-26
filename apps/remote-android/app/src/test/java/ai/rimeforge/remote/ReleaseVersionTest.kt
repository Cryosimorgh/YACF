package ai.rimeforge.remote

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ReleaseVersionTest {
    @Test fun majorMigrationPreservesMonotonicCodes() {
        assertEquals(61L, Updates.releaseCode("remote-v1.0.61"))
        assertEquals(2000000L, Updates.releaseCode("remote-v1.0.2000000"))
        assertEquals(2000000L, Updates.releaseCode("remote-v2.0.0"))
        assertEquals(2000001L, Updates.releaseCode("remote-v2.0.1"))
        assertEquals(2001000L, Updates.releaseCode("remote-v2.1.0"))
        assertNull(Updates.releaseCode("remote-v2.1000.0"))
        assertNull(Updates.releaseCode("remote-dev-v2.0.1"))
    }
}
