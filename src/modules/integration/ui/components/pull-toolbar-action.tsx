import { ArrowDownToLineIcon, ChevronDownIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button } from "@/shared/ui/components/ui/button"
import { ButtonGroup } from "@/shared/ui/components/ui/button-group"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shared/ui/components/ui/dropdown-menu"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"

import { PULL_MODES } from "../../domain/pull"
import { useIntegrationActions } from "../hooks/use-integration-actions"
import { usePullCurrent } from "../hooks/use-pull-current"
import { pullCommandLabel, pullModeName } from "./pull-text"

/**
 * The toolbar's Pull, split: the button pulls the branch checked out in
 * the session's mode; the arrow beside it picks merge, rebase or
 * fast-forward only, which pulls and becomes the session's mode. Disabled,
 * both stay focusable and the tooltip says why.
 */
export function PullToolbarAction() {
  const { t } = useTranslation(["integration", "common"])
  const actions = useIntegrationActions()
  const current = usePullCurrent()
  const reason = current.kind === "blocked" ? current.reason : null
  const disabled = reason !== null || actions.pulling
  const explanation = (
    <div className="flex max-w-64 flex-col gap-1">
      <p>{t("toolbar.pullHint", { ns: "common" })}</p>
      <p>
        {t("pull.toolbar.mode", { mode: pullModeName(actions.pullMode, t) })}
      </p>
      {reason !== null && <p>{reason}</p>}
    </div>
  )

  const modesTrigger = (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t("pull.toolbar.modes")}
      disabled={disabled}
      focusableWhenDisabled
    >
      <ChevronDownIcon />
    </Button>
  )

  return (
    <ButtonGroup aria-label={t("pull.toolbar.group")}>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              disabled={disabled}
              focusableWhenDisabled
              onClick={() => {
                actions.pull(actions.pullMode)
              }}
            />
          }
        >
          {actions.pulling ? <Spinner aria-hidden /> : <ArrowDownToLineIcon />}
          {t("toolbar.pull", { ns: "common" })}
        </TooltipTrigger>
        <TooltipContent>{explanation}</TooltipContent>
      </Tooltip>
      <DropdownMenu>
        {/* The arrow says why it is disabled, as the button beside it
            does. Enabled, its tooltip stays off: on the same trigger, it
            would close the menu as it opens. */}
        <Tooltip disabled={!disabled}>
          <TooltipTrigger
            render={<DropdownMenuTrigger render={modesTrigger} />}
          />
          <TooltipContent>{explanation}</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="start" className="w-auto min-w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("pull.toolbar.modes")}</DropdownMenuLabel>
            {/* Each item pulls, even the mode already chosen: a click,
                not a change of value. */}
            <DropdownMenuRadioGroup value={actions.pullMode}>
              {PULL_MODES.map((mode) => (
                <DropdownMenuRadioItem
                  key={mode}
                  value={mode}
                  // Picking a mode pulls: the menu has done its job.
                  closeOnClick
                  onClick={() => {
                    actions.pull(mode)
                  }}
                >
                  {pullCommandLabel(mode, t)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  )
}
