"use client";

import { useState } from "react";
import { Loader2, MessageSquare, MessageSquarePlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Order } from "@/lib/types";
import { patchOrder } from "./api";
import { notifyError, useCan } from "./handle-auth";

/** Comment icon button: shows the comment on hover, opens the editor on click (only with orders.comment; otherwise the hover stays, read-only). */
export function CommentButton({ order, onClick }: { order: Pick<Order, "id" | "comment">; onClick: () => void }) {
  const canComment = useCan()("orders.comment");
  const has = order.comment.trim().length > 0;
  if (!canComment) {
    if (!has) return null;
    return (
      <HoverCard>
        <HoverCardTrigger
          delay={150}
          render={<span tabIndex={0} role="img" aria-label={`Comment on order ${order.id}`} className="inline-flex size-8 items-center justify-center rounded-lg" />}
        >
          <MessageSquare className="size-4 fill-primary/15 text-primary" />
        </HoverCardTrigger>
        <HoverCardContent align="end" className="w-72">
          <div className="mb-1 text-xs font-medium text-muted-foreground">Comment · #{order.id}</div>
          <p className="max-h-48 overflow-y-auto text-sm break-words whitespace-pre-wrap">{order.comment}</p>
        </HoverCardContent>
      </HoverCard>
    );
  }
  if (!has) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button variant="ghost" size="icon-sm" onClick={onClick} aria-label={`Add comment to order ${order.id}`} />
          }
        >
          <MessageSquarePlus className="text-muted-foreground" />
        </TooltipTrigger>
        <TooltipContent>Add comment</TooltipContent>
      </Tooltip>
    );
  }
  return (
    <HoverCard>
      <HoverCardTrigger
        delay={150}
        render={
          <Button variant="ghost" size="icon-sm" onClick={onClick} aria-label={`Edit comment on order ${order.id}`} />
        }
      >
        <MessageSquare className="fill-primary/15 text-primary" />
      </HoverCardTrigger>
      <HoverCardContent align="end" className="w-72">
        <div className="mb-1 text-xs font-medium text-muted-foreground">Comment · #{order.id}</div>
        <p className="max-h-48 overflow-y-auto text-sm break-words whitespace-pre-wrap">{order.comment}</p>
        <div className="mt-1.5 text-xs text-muted-foreground">Click the icon to edit</div>
      </HoverCardContent>
    </HoverCard>
  );
}

function CommentForm({
  order,
  onClose,
  onSaved,
}: {
  order: Order;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [text, setText] = useState(order.comment);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await patchOrder(order.id, { comment: text.trim() });
      toast.success(`Comment saved on #${order.id}`);
      onSaved();
      onClose();
    } catch (e) {
      notifyError("Could not save comment", e);
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Comment · Order #{order.id}</DialogTitle>
        <DialogDescription>
          {order.customerName} — visible to the whole team. Works on orders in any stage.
        </DialogDescription>
      </DialogHeader>
      <Textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Add a note about this order…"
        className="min-h-28"
        maxLength={2000}
      />
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={save} disabled={saving || text.trim() === order.comment.trim()}>
          {saving && <Loader2 className="animate-spin" />} Save comment
        </Button>
      </DialogFooter>
    </>
  );
}

export function CommentDialog({
  order,
  onClose,
  onSaved,
}: {
  order: Order | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={order !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {order && <CommentForm key={order.id} order={order} onClose={onClose} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}
