/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
export { WorkspaceApp } from './WorkspaceApp'
export {
  WorkspaceStage,
  registerWorkspaceStageRenderer,
} from './components/WorkspaceStage'
export type {
  WorkspaceStageCustomRenderer,
  WorkspaceStageProps,
} from './components/WorkspaceStage'
export {
  BillingRuleModal,
  HelpPopover,
  closeAllHelpPopovers,
  computeHelpPopoverPlacement,
  getActiveHelpPopoverId,
} from './components/shared'
export {
  ChatMediaResultCard,
  MEDIA_OPERATIONS,
  MediaProcessorDialog,
  MediaProcessorHost,
  closeMediaProcessor,
  openMediaProcessor,
  resolveBidirectionalChatMediaTargets,
  useMediaToolsStore,
} from './media-tools'
export type {
  ChatMediaExecutionResult,
  ChatMediaTarget,
  MediaJobRecord,
  MediaOperationId,
  MediaProcessorPrefill,
} from './media-tools'
export {
  AssetsDialog,
  ReferenceAssetPickerDialog,
  TextAssetPickerDialog,
} from './assets'
export type {
  AssetKind,
  AssetSemanticTag,
  AssetsDialogProps,
  MessageAttachmentRef,
  ReferenceAssetPickerDialogProps,
  TextAssetPickerDialogProps,
  WorkspaceAssetItem,
} from './assets'
export {
  CloudChatStage,
  CompareDialog,
  HistoryDrawer,
  TurnNavigator,
  openMediaTools,
  registerChatComposerSlot,
  registerChatMessageAction,
  registerChatMessageArtifactRenderer,
  registerMediaToolsHandler,
} from './chat'
export type {
  ChatComposerSlotContext,
  ChatComposerSlotRegistration,
  ChatMessageActionContext,
  ChatMessageActionRegistration,
  ChatMessageArtifactContext,
  ChatMessageArtifactRenderer,
  MediaToolsOpenPayload,
  OpenMediaToolsHandler,
  WorkspaceConversationItem,
  WorkspaceMessageItem,
} from './chat'
export * from './types'
