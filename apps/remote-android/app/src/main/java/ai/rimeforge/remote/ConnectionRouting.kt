package ai.rimeforge.remote

internal object ConnectionRouting {
    fun key(connection:String,raw:String):String {
        require(connection.isNotBlank()&&!connection.contains('/')&&raw.isNotBlank()){"Invalid project identity"}
        return "$connection/$raw"
    }
    fun parse(key:String):Pair<String,String> {
        val connection=key.substringBefore('/',"")
        val raw=key.substringAfter('/',"")
        require(connection.isNotBlank()&&raw.isNotBlank()){"Invalid project routing ID"}
        return connection to raw
    }
}
