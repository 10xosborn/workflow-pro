// The web QA build's stand-in for the background pass (PLAN.md sections 12 and 14): a browser has
// no background task, so the outbox sends only while the page is open. background-task.native.ts is
// the phone's.

export async function startBackgroundSending(): Promise<void> {
  // Nothing to register in a browser.
}

export async function stopBackgroundSending(): Promise<void> {
  // Nothing registered in a browser.
}
