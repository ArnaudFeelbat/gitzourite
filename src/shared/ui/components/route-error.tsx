import type { ParseKeys } from "i18next"
import { useTranslation } from "react-i18next"
import { isRouteErrorResponse, useRouteError } from "react-router"

import { GatewayError } from "@/shared/application"

import { gatewayErrorTextKey } from "../lib/gateway-error-text"
import { Button } from "./ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "./ui/empty"

const NOT_FOUND_STATUS = 404

/**
 * Every route's error boundary: a screen that threw, or an address that
 * matches none. It never shows the raw error or its stack (CLAUDE.md,
 * Errors): a GatewayError gets its translated sentence, anything else a
 * generic one.
 */
export function RouteError() {
  const error = useRouteError()
  if (isRouteErrorResponse(error) && error.status === NOT_FOUND_STATUS) {
    return <RouteNotFound />
  }
  return (
    <RouteProblem
      title="routeError.unexpectedTitle"
      description={
        error instanceof GatewayError
          ? gatewayErrorTextKey(error.kind)
          : "routeError.unexpectedDescription"
      }
      reload
    />
  )
}

/** The boundary for a crash of the shell itself, which takes the window. */
export function StandaloneRouteError() {
  return (
    <main className="grid min-h-svh place-items-center p-6">
      <RouteError />
    </main>
  )
}

/** An address inside the app that matches no screen. */
export function RouteNotFound() {
  return (
    <RouteProblem
      title="routeError.notFoundTitle"
      description="routeError.notFoundDescription"
      reload={false}
    />
  )
}

interface RouteProblemProps {
  readonly title: ParseKeys
  readonly description: ParseKeys
  /** Offer to reload: a crash may not happen again, a wrong address will. */
  readonly reload: boolean
}

function RouteProblem({ title, description, reload }: RouteProblemProps) {
  const { t } = useTranslation()

  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>
          <h1>{t(title)}</h1>
        </EmptyTitle>
        <EmptyDescription>{t(description)}</EmptyDescription>
      </EmptyHeader>
      {reload && (
        <EmptyContent>
          <Button
            onClick={() => {
              window.location.reload()
            }}
          >
            {t("routeError.reload")}
          </Button>
        </EmptyContent>
      )}
    </Empty>
  )
}
