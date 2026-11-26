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
import { registerWorkspaceStageRenderer } from '../components/WorkspaceStage'
import { AudioStudioStage } from './AudioStudioStage'
import { ImageStudioStage } from './ImageStudioStage'
import { VideoStudioStage } from './VideoStudioStage'

/**
 * Registers Wave-3 Multimodal Studios (`image`, `video`, `audio`) into
 * `<WorkspaceStage />`, returning `null` for `chat` models so Wave-2
 * `CloudChatStage` remains completely unaffected.
 */
registerWorkspaceStageRenderer((props) => {
  if (!props.activeModel) return null
  switch (props.activeModel.category) {
    case 'image':
      return <ImageStudioStage {...props} />
    case 'video':
      return <VideoStudioStage {...props} />
    case 'audio':
      return <AudioStudioStage {...props} />
    default:
      return null
  }
})
