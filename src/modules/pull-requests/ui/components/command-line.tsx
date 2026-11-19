/** `gh`'s commands, typed as they are: a command is not translated. */
export const GH_LOGIN = "gh auth login"
export const GH_LOGOUT = "gh auth logout"

/**
 * A command to type in a terminal, as code; one click selects all of it,
 * ready to copy.
 */
export function CommandLine({ command }: { readonly command: string }) {
  return (
    <code className="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground select-all">
      {command}
    </code>
  )
}
