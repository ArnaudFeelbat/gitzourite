import { useEffect, useEffectEvent, useRef } from "react"
import { useTranslation } from "react-i18next"

import { useContainer } from "@/composition/container-context"
import {
  useActiveRepository,
  useOpenRepositories,
  type KnownRepository,
} from "@/modules/repositories"
import { GatewayError } from "@/shared/application"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import type { StopWatching } from "../../application/ports/repository-watcher"
import { toastFailure } from "./outcome-toasts"

/**
 * Watches the repository of every open tab, for as long as its tab is
 * open, and reads the one shown again when it changes outside the app.
 * Another tab's data is read again when it is shown.
 */
export function RepositoryWatchers() {
  return useOpenRepositories().map((repository) => (
    <RepositoryWatch key={repository.path} repository={repository} />
  ))
}

function RepositoryWatch({
  repository,
}: {
  readonly repository: KnownRepository
}) {
  const { t } = useTranslation("workingCopy")
  const { workingCopy } = useContainer()
  const active = useActiveRepository()
  const reload = useReloadRepository()
  // A change that comes while the last one is still being read is read
  // once more after it, not as many times as it came.
  const reading = useRef(false)
  const readAgain = useRef(false)

  const readAfterChange = useEffectEvent((): void => {
    if (active?.path !== repository.path) {
      return
    }
    if (reading.current) {
      readAgain.current = true
      return
    }
    reading.current = true
    // Read through a call: the flag changes while `reload` is awaited.
    const changedMeanwhile = () => readAgain.current
    const readUntilQuiet = async () => {
      do {
        readAgain.current = false
        await reload()
      } while (changedMeanwhile())
    }
    void readUntilQuiet().finally(() => {
      reading.current = false
    })
  })
  // Watching is a convenience: a failure says so, and the app carries on.
  const reportFailure = useEffectEvent((cause: unknown) => {
    toastFailure(
      t("watch.failed", { name: repository.name }),
      cause instanceof GatewayError ? cause.details : null
    )
  })

  // The file watcher is a system outside React, subscribed per tab.
  useEffect(() => {
    let stop: StopWatching | null = null
    let ended = false
    const end = (stopWatching: StopWatching) => {
      stopWatching().catch(reportFailure)
    }
    workingCopy.watcher
      .watch(repository.path, () => {
        readAfterChange()
      })
      .then((stopWatching) => {
        if (ended) {
          end(stopWatching)
        } else {
          stop = stopWatching
        }
      }, reportFailure)
    return () => {
      ended = true
      if (stop !== null) {
        end(stop)
      }
    }
  }, [workingCopy.watcher, repository.path])

  return null
}
