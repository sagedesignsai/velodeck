"use client"

import * as React from "react"
import { IconCircleCheck, IconLoader2, IconTerminal2 } from "@tabler/icons-react"

import { Button } from "@velodeck/ui/components/button"
import { CodeBlock, CodeBlockContent } from "@velodeck/ui/components/code-block"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@velodeck/ui/components/input-group"
import { Marker, MarkerContent } from "@velodeck/ui/components/marker"
import {
  MessageScroller,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@velodeck/ui/components/message-scroller"
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@velodeck/ui/components/trace"
import { cn } from "@velodeck/ui/lib/utils"

function Chat({
  className,
  children,
  ...props
}: React.ComponentProps<typeof MessageScroller>) {
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller className={className} {...props}>
        <MessageScrollerViewport>
          <MessageScrollerContent className="flex min-h-full flex-col gap-3">
            {children}
          </MessageScrollerContent>
        </MessageScrollerViewport>
      </MessageScroller>
    </MessageScrollerProvider>
  )
}

function ChatTurn({
  messageId,
  fromUser = false,
  className,
  ...props
}: React.ComponentProps<typeof MessageScrollerItem> & {
  fromUser?: boolean
}) {
  return (
    <MessageScrollerItem
      messageId={messageId}
      scrollAnchor={fromUser}
      className={cn("w-full", className)}
      {...props}
    />
  )
}

function Checkpoint({
  label,
  onRestore,
  className,
}: {
  label: string
  onRestore?: () => void
  className?: string
}) {
  return (
    <Marker variant="separator" className={className}>
      <MarkerContent className="inline-flex items-center gap-2">
        {label}
        {onRestore && (
          <Button size="xs" variant="outline" onClick={onRestore}>
            Restore
          </Button>
        )}
      </MarkerContent>
    </Marker>
  )
}

function Plan({
  title,
  completed,
  total,
  children,
}: {
  title: string
  completed: number
  total: number
  children: React.ReactNode
}) {
  return (
    <Trace>
      <TraceCollapsible defaultOpen>
        <TraceCollapsibleTrigger>
          <TraceLine status={completed < total ? "running" : undefined}>
            <TraceTitle>{title}</TraceTitle>
            <TraceDescription>
              {completed} of {total} done
            </TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>{children}</Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}

function PlanStep({
  title,
  state = "pending",
}: {
  title: string
  state?: "complete" | "running" | "pending"
}) {
  return (
    <TraceLine status={state === "pending" ? "pending" : state === "running" ? "running" : undefined}>
      <TraceIcon>
        {state === "complete" ? (
          <IconCircleCheck />
        ) : state === "running" ? (
          <IconLoader2 className="animate-spin" />
        ) : null}
      </TraceIcon>
      <TraceTitle>{title}</TraceTitle>
    </TraceLine>
  )
}

function PromptInput({
  value,
  onValueChange,
  onSubmit,
  placeholder = "Ask VeloDeck to shape your sound...",
  disabled = false,
  sendDisabled = false,
  leadingAction,
  className,
}: {
  value: string
  onValueChange: (value: string) => void
  onSubmit: () => void
  placeholder?: string
  disabled?: boolean
  sendDisabled?: boolean
  leadingAction?: React.ReactNode
  className?: string
}) {
  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <InputGroup>
        <InputGroupTextarea
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          rows={2}
          className="p-3"
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault()
              onSubmit()
            }
          }}
        />
        <InputGroupAddon align="block-end">
          {leadingAction}
          <span className="mr-auto text-[10px] text-muted-foreground">
            Enter to send · Shift+Enter for a new line
          </span>
          <InputGroupButton
            type="submit"
            size="icon-sm"
            variant="default"
            className="rounded-full"
            disabled={disabled || sendDisabled || !value.trim()}
            aria-label="Send message"
          >
            <span aria-hidden="true">↑</span>
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
}

function Reasoning({
  text,
  streaming = false,
}: {
  text: string
  streaming?: boolean
}) {
  const [open, setOpen] = React.useState<boolean>()
  const line = (
    <TraceLine status={streaming ? "running" : undefined}>
      <TraceIcon>
        {streaming ? <IconLoader2 className="animate-spin" /> : <IconCircleCheck />}
      </TraceIcon>
      <TraceTitle>{streaming ? "Thinking" : "Thought"}</TraceTitle>
    </TraceLine>
  )

  if (!text) return <>{line}</>
  return (
    <TraceCollapsible open={open ?? streaming} onOpenChange={setOpen}>
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="whitespace-pre-wrap">
        {text}
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

function Task({
  title,
  state = "running",
  children,
}: {
  title: string
  state?: "running" | "error" | "complete"
  children?: React.ReactNode
}) {
  const [open, setOpen] = React.useState(state === "running")
  const status = state === "complete" ? undefined : state
  return (
    <Trace>
      <TraceCollapsible open={open} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine status={status}>
            {state === "running" && (
              <TraceIcon>
                <IconLoader2 className="animate-spin" />
              </TraceIcon>
            )}
            <TraceTitle>{title}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        {children && (
          <TraceCollapsibleContent keepMounted>
            <Trace>{children}</Trace>
          </TraceCollapsibleContent>
        )}
      </TraceCollapsible>
    </Trace>
  )
}

function TaskStep({ children }: { children: React.ReactNode }) {
  return (
    <TraceLine>
      <TraceIcon>
        <IconCircleCheck />
      </TraceIcon>
      <TraceTitle>{children}</TraceTitle>
    </TraceLine>
  )
}

function Tool({
  title,
  output,
  state,
  streaming = false,
  language,
}: {
  title: string
  output?: string
  state?: "error" | "denied" | "complete"
  streaming?: boolean
  language?: string
}) {
  const failed = state === "error"
  const complete = state === "complete"
  const line = (
    <TraceLine status={failed ? "error" : streaming ? "running" : undefined}>
      <TraceIcon>
        {streaming ? (
          <IconLoader2 className="animate-spin" />
        ) : complete ? (
          <IconCircleCheck />
        ) : (
          <IconTerminal2 />
        )}
      </TraceIcon>
      <TraceTitle>
        {failed
          ? "Failed"
          : state === "denied"
            ? "Needs approval"
            : streaming
              ? "Running"
              : complete
                ? "Completed"
                : "Tool call"}{' '}
        {title}
      </TraceTitle>
    </TraceLine>
  )
  if (!output || state === "denied") return line
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <CodeBlock size="sm" variant={failed ? "destructive" : "default"}>
          <CodeBlockContent wrap language={language} className="max-h-64">
            {output}
          </CodeBlockContent>
        </CodeBlock>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

export {
  Chat,
  ChatTurn,
  Checkpoint,
  Plan,
  PlanStep,
  PromptInput,
  Reasoning,
  Task,
  TaskStep,
  Tool,
}
