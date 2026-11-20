import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"

import { AUTO_GRAPH_WIDTH, type GraphWidth } from "../../domain/graph-width"
import { historyKeys } from "./query-keys"

export interface GraphWidthSetting {
  readonly width: GraphWidth
  /** Shows `width` at once, and keeps it for the next launch. */
  readonly change: (width: GraphWidth) => void
}

/**
 * The width the graph's column was given, the same for every repository.
 * Until it is read, or when it cannot be, the column fits its lanes.
 */
export function useGraphWidth(): GraphWidthSetting {
  const { history } = useContainer()
  const { t } = useTranslation("history")
  const queryClient = useQueryClient()
  const key = historyKeys.graphWidth()
  const kept = useQuery({
    queryKey: key,
    queryFn: () => history.preferences.loadGraphWidth(),
    // Only this window writes it, through `change`.
    staleTime: Infinity,
  })
  const save = useMutation({
    mutationFn: (width: GraphWidth) =>
      history.preferences.saveGraphWidth(width),
    onMutate: (width) => {
      queryClient.setQueryData(key, width)
    },
    // The column keeps the width shown; only the next launch would lose it.
    onError: () => {
      toast.error(t("graph.widthNotSaved"))
    },
  })
  return {
    width: kept.data ?? AUTO_GRAPH_WIDTH,
    change: (width) => {
      save.mutate(width)
    },
  }
}
