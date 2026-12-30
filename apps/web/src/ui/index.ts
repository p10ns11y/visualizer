export { definePrimitive } from "@ui-sdk/core";
export { createAgent, registerTools, type ObservedChange } from "@ui-sdk/react/agent";
export { createCollapsibleController } from "@ui-sdk/react/collapsible";
export { createDialogController } from "@ui-sdk/react/dialog";
export { createHistory, type HistoryEntry, type HistoryOptions } from "@ui-sdk/react/history";
export {
  createOverlays,
  overlays,
  type OverlayEntry,
  type OverlayHostProps,
  type Overlays,
} from "@ui-sdk/react/overlays";
export { createPopoverController } from "@ui-sdk/react/popover";
export { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
export {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogShortcut,
  AlertDialogTitle,
  AlertDialogTrigger,
  confirm,
  createAlertDialogController,
  type AlertDialogController,
  type AlertDialogProps,
  type ConfirmEntry,
  type ConfirmOptions,
} from "@/components/ui/alert-dialog";
export { Badge, badgeVariants } from "@/components/ui/badge";
export { Button, buttonVariants } from "@/components/ui/button";
export { ButtonGroup, ButtonGroupSeparator, ButtonGroupText, buttonGroupVariants } from "@/components/ui/button-group";
export {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
export { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
export { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
export { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
export { Input } from "@/components/ui/input";
export {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
export { Radio, RadioGroup, RadioGroupItem, RadioIndicator } from "@/components/ui/radio-group";
export { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
export { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@/components/ui/segmented";
export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
export { Separator } from "@/components/ui/separator";
export {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
export { Skeleton } from "@/components/ui/skeleton";
export { Switch, SwitchThumb } from "@/components/ui/switch";
export { Tabs, TabsContent, TabsList, TabsTrigger, tabsListVariants } from "@/components/ui/tabs";
export { Textarea } from "@/components/ui/textarea";
export {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastProgress,
  ToastRegion,
  ToastTitle,
  createToaster,
  toast,
  type ToastData,
  type ToastItem,
  type ToastOptions,
  type ToastRegionProps,
  type ToastType,
  type Toaster,
} from "@/components/ui/toast";
export { Toggle, toggleVariants } from "@/components/ui/toggle";
export { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
export {
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
  createTokenInputController,
  type Token,
  type TokenInputController,
  type TokenInputValue,
} from "@/components/ui/token-input";
export { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
export {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuGroup,
  TriggerMenuGroupLabel,
  TriggerMenuHint,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuItemIcon,
  TriggerMenuList,
  TriggerMenuSeparator,
  TriggerMenuStatus,
  createTriggerMenuController,
} from "@/components/ui/trigger-menu";
export { ElyxRenderRoot, type ElyxRenderRootProps } from "./ElyxRenderRoot";
export {
  FilterBar,
  Grid,
  Inline,
  SectionHeader,
  Stack,
  ToolbarRow,
  ViewShell,
  type GridColumns,
  type SpaceToken,
} from "./layout";
export { ErrorFallbackCard, MetricReadout, MonoLabel, StatusPill, SurfaceCard } from "./observatory";
export { OverlayHost, createConfirm, type ConfirmAsk } from "./overlays";
export { ChoiceGroup, ChoiceItem, FileInput, Segmented, SwitchField, type By } from "./primitives";
// Knowns UI (Free MIT) adaptations for the 25-issue prototype sweep; see CREDITS.md.
export {
  AgentLoader,
  LiveActivity,
  SaveState,
  StatusDot,
  ThinkingState,
  type SaveStateValue,
  type StatusDotState,
} from "@/components/ui/knowns-status";
export {
  AgentHandoff,
  AgentLanes,
  AgentPlan,
  ApprovalPrompt,
  ClarifyChoice,
  PermissionRequest,
  ToolCallCard,
  type Lane,
  type PermissionScope,
  type PlanStep,
  type ToolCallStatus,
} from "@/components/ui/knowns-agent";
export {
  ActivityFeed,
  CodeBlock,
  ContextWindow,
  JsonInspector,
  Stepper,
  TraceWaterfall,
  type Span,
} from "@/components/ui/knowns-data";
export {
  AutofillField,
  FileDrop,
  FileResult,
  GhostPromptInput,
  HoldButton,
  LockedAction,
  MagnetChips,
  NativeSelect,
  OnboardingChecklist,
} from "@/components/ui/knowns-input";
export {
  AgentCursor,
  CallOverlay,
  CommandMenu,
  CommentPin,
  CommentThread,
  DeviceFrame,
  ResizeHandle,
  ToastStack,
  type Command,
  type CommentNote,
  type Device,
  type ToastNote,
} from "@/components/ui/knowns-frame";
