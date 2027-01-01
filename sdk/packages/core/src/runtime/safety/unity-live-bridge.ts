// Editor-only, local file IPC. No sockets, no shell, no arbitrary code execution.
// Stored as source so Unity compiles it against its own installed Editor API.
export const UNITY_BRIDGE_SOURCE = `// RimeForge Unity verification bridge v1. Editor-only.
using System;
using System.IO;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.Compilation;
using UnityEngine;

namespace RimeForge.Verification
{
    [InitializeOnLoad]
    internal static class CompileBridge
    {
        [Serializable]
        private class Result
        {
            public string nonce;
            public int protocol = 1;
            public int assemblies;
            public int errors;
            public string[] diagnostics;
            public string status;
        }

        private static readonly string Dir = Path.GetFullPath(Path.Combine(Application.dataPath, "../Library/RimeForgeVerification"));
        private static string active;
        private static bool started;
        private static object activeContext;
        private static int assemblies, errors;
        private static readonly List<string> diagnostics = new List<string>();
        private static double nextPoll;

        static CompileBridge()
        {
            // Batch mode owns its own log and process; never consume a live request.
            if (Application.isBatchMode) return;
            EditorApplication.update += Poll;
            CompilationPipeline.compilationStarted += OnStarted;
            CompilationPipeline.assemblyCompilationFinished += OnAssembly;
            CompilationPipeline.compilationFinished += OnFinished;
        }

        private static void Poll()
        {
            if (EditorApplication.timeSinceStartup < nextPoll) return;
            nextPoll = EditorApplication.timeSinceStartup + 0.5;
            if (!Directory.Exists(Dir)) return;
            try
            {
                string[] requests = Directory.GetFiles(Dir, "*.request");
                if (requests.Length == 0) return;
                bool playing = EditorApplication.isPlayingOrWillChangePlaymode;
                bool busy = active != null || EditorApplication.isCompiling || EditorApplication.isUpdating;
                // Liveness is diagnostic only; the client still requires a nonce-bound result.
                File.WriteAllText(Path.Combine(Dir, "heartbeat"), playing ? "playing" : busy ? "compiling" : "idle");
                if (playing || busy) return;
                foreach (string file in requests)
                {
                    string id = Path.GetFileNameWithoutExtension(file);
                    Guid parsed;
                    if (!Guid.TryParseExact(id, "N", out parsed)) continue;
                    // Requests from crashed/cancelled clients are not executed indefinitely.
                    if (DateTime.UtcNow - File.GetLastWriteTimeUtc(file) > TimeSpan.FromMinutes(15)) continue;
                    if (File.Exists(Path.Combine(Dir, id + ".result"))) continue;
                    // Import pending changes before starting the tracked compilation.
                    // If import starts its own compile, wait for it to finish/reload.
                    AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
                    if (EditorApplication.isCompiling || EditorApplication.isUpdating) return;
                    active = id;
                    started = false;
                    activeContext = null;
                    assemblies = errors = 0;
                    diagnostics.Clear();
                    File.WriteAllText(Path.Combine(Dir, id + ".ack"), "");
#if UNITY_2021_3_OR_NEWER
                    CompilationPipeline.RequestScriptCompilation(RequestScriptCompilationOptions.CleanBuildCache);
#else
                    CompilationPipeline.RequestScriptCompilation();
#endif
                    return; // Only one request per compilation.
                }
            }
            catch (Exception ex)
            {
                if (active != null)
                {
                    errors++;
                    diagnostics.Add(ex.Message);
                    Finish("failed");
                }
            }
        }

        private static void OnStarted(object context)
        {
            if (active != null && !started) { started = true; activeContext = context; }
        }

        private static void OnAssembly(string assembly, CompilerMessage[] messages)
        {
            if (active == null || !started) return;
            assemblies++;
            foreach (CompilerMessage message in messages)
            {
                if (message.type != CompilerMessageType.Error) continue;
                errors++;
                if (diagnostics.Count < 30)
                {
                    string diagnostic = message.file + "(" + message.line + "," + message.column + "): " + message.message;
                    diagnostics.Add(diagnostic.Length > 2000 ? diagnostic.Substring(0, 2000) : diagnostic);
                }
            }
        }

        private static void OnFinished(object context)
        {
            if (active == null || !started || !System.Object.Equals(activeContext, context)) return;
            // A zero-assembly event is not evidence of a fresh compilation.
            Finish(errors == 0 && assemblies > 0 ? "passed" : "failed");
        }

        private static void Finish(string status)
        {
            string id = active;
            active = null;
            if (id == null || !File.Exists(Path.Combine(Dir, id + ".request"))) return;
            string destination = Path.Combine(Dir, id + ".result");
            string temp = destination + ".tmp";
            Result result = new Result { nonce = id, assemblies = assemblies, errors = errors,
                diagnostics = diagnostics.ToArray(), status = status };
            try
            {
                File.WriteAllText(temp, JsonUtility.ToJson(result));
                if (!File.Exists(destination)) File.Move(temp, destination);
            }
            catch (Exception ex) { Debug.LogWarning("RimeForge verification result could not be written: " + ex.Message); }
            finally { if (File.Exists(temp)) File.Delete(temp); }
        }
    }
}
`;

export const UNITY_BRIDGE_ASMDEF = JSON.stringify({
	name: "RimeForge.UnityVerification.Editor",
	includePlatforms: ["Editor"],
	autoReferenced: false,
}, null, 2) + "\n";
