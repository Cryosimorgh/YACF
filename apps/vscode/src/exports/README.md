# Rimeforge API

The Rimeforge extension exposes an API that can be used by other extensions. To use this API in your extension:

1. Copy `src/extension-api/rimeforge.d.ts` to your extension's source directory.
2. Include `rimeforge.d.ts` in your extension's compilation.
3. Get access to the API with the following code:

    ```ts
    const rimeforgeExtension = vscode.extensions.getExtension<RimeforgeAPI>("saoudrizwan.claude-dev")

    if (!rimeforgeExtension?.isActive) {
    	throw new Error("Rimeforge extension is not activated")
    }

    const rimeforge = rimeforgeExtension.exports

    if (rimeforge) {
    	// Now you can use the API

    	// Start a new task with an initial message
    	await rimeforge.startNewTask("Hello, Rimeforge! Let's make a new project...")

    	// Start a new task with an initial message and images
    	await rimeforge.startNewTask("Use this design language", ["data:image/webp;base64,..."])

    	// Send a message to the current task
    	await rimeforge.sendMessage("Can you fix the @problems?")

    	// Simulate pressing the primary button in the chat interface (e.g. 'Save' or 'Proceed While Running')
    	await rimeforge.pressPrimaryButton()

    	// Simulate pressing the secondary button in the chat interface (e.g. 'Reject')
    	await rimeforge.pressSecondaryButton()
    } else {
    	console.error("Rimeforge API is not available")
    }
    ```

    **Note:** To ensure that the `saoudrizwan.claude-dev` extension is activated before your extension, add it to the `extensionDependencies` in your `package.json`:

    ```json
    "extensionDependencies": [
        "saoudrizwan.claude-dev"
    ]
    ```

For detailed information on the available methods and their usage, refer to the `rimeforge.d.ts` file.
