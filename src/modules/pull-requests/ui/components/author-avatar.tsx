import { UserXIcon } from "lucide-react"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/ui/components/ui/avatar"

import type { GitHubUser } from "../../domain/pull-request"

/**
 * An author's GitHub picture, decorative: the login is always written next
 * to it. Its initial stands in while the picture loads or when it cannot,
 * and a deleted account shows as one.
 */
export function AuthorAvatar({
  author,
  size = "sm",
}: {
  readonly author: GitHubUser | null
  readonly size?: "sm" | "default"
}) {
  return (
    <Avatar size={size} aria-hidden>
      {author !== null && <AvatarImage src={author.avatarUrl} alt="" />}
      <AvatarFallback>
        {author === null ? (
          <UserXIcon className="size-3.5" />
        ) : (
          author.login.slice(0, 1).toUpperCase()
        )}
      </AvatarFallback>
    </Avatar>
  )
}
