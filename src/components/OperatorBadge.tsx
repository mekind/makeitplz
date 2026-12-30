import { OPERATOR_LABEL } from "@shared/copy";
import { Badge } from "@/ui";

export function OperatorBadge() {
  return <Badge tone="operator">{OPERATOR_LABEL}</Badge>;
}
