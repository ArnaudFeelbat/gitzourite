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

import { PULL_MODES } from "../../domain/pull"
import { useIntegrationActions } from "../hooks/use-integration-actions"
import { usePullCurrent } from "../hooks/use-pull-current"
import { pullCommandLabel } from "./pull-text"

/**
 * The toolbar's Pull, split: the button pulls the branch checked out in
 * the session's mode; the arrow beside it picks merge, rebase or
 * fast-forward only, which pulls and becomes the session's mode. Disabled,
 * both stay focusable.
 */
export function PullToolbarAction() {
  const { t } = useTranslation(["integration", "common"])
  const actions = useIntegrationActions()
  const current = usePullCurrent()
  const disabled = current.kind === "blocked" || actions.pulling

  return (
    <ButtonGroup aria-label={t("pull.toolbar.group")}>
      <Button
        variant="ghost"
        disabled={disabled}
        focusableWhenDisabled
        onClick={() => {
          actions.pull(actions.pullMode)
        }}
      >
        {actions.pulling ? <Spinner aria-hidden /> : <ArrowDownToLineIcon />}
        {t("toolbar.pull", { ns: "common" })}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("pull.toolbar.modes")}
              disabled={disabled}
              focusableWhenDisabled
            >
              <ChevronDownIcon />
            </Button>
          }
        />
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
