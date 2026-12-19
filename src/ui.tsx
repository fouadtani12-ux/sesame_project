import * as Dialog from "@radix-ui/react-dialog";
import { X, CloudCheck, CloudOff, TriangleAlert } from "lucide-react";
import { Button } from "./components/ui/button";
import type { Survey } from "./model";
import type { ReactNode } from "react";
export { Button };
export function Logo() {
  return (
    <div className="logo">
      <img src="/icon.svg" alt="" />
      <span>
        SESAME <strong>ENQUÊTE</strong>
      </span>
    </div>
  );
}
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[#0b2b2166]" />
        <Dialog.Content aria-describedby={undefined} className="modal">
          <div className="flex justify-between items-center gap-2 mb-4">
            <Dialog.Title className="text-xl font-bold text-[#103e31]">
              {title}
            </Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Fermer">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function SyncState({ row }: { row: Survey }) {
  const issue = row.conflict || row.error;
  const Icon = issue ? TriangleAlert : row.dirty ? CloudOff : CloudCheck;
  return (
    <span className={"sync " + (issue ? "warn" : "")}>
      <Icon size={16} />
      {row.conflict
        ? "Conflit à résoudre"
        : row.error
          ? "Envoi refusé"
          : row.dirty
            ? "Enregistré localement"
            : "Synchronisé"}
    </span>
  );
}
export function StatusBadge({ row }: { row: Survey }) {
  return (
    <span
      className={
        "badge " +
        (row.status === "Brouillon"
          ? "draft"
          : row.status === "Terminée"
            ? "done"
            : "")
      }
    >
      {row.status}
    </span>
  );
}
export const dateFr = (v: unknown) =>
  typeof v === "string" && v ? v.split("-").reverse().join("/") : "—";
