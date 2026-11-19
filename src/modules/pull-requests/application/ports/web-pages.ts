/**
 * Opens a page of the web (a pull request on GitHub, a CI run, a link of a
 * description) in the system's browser, apart from the app's window, which
 * never navigates away. The URL is whatever the page linked to: the side
 * that opens it decides what it accepts, since a description is written by
 * anyone who can open a pull request.
 *
 * Rejects with a GatewayError of kind `rejected` for a URL that is not an
 * absolute `https://` one to a host, and with another kind when no browser
 * opened.
 */
export interface WebPages {
  open(url: string): Promise<void>
}
