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
import { CloudChatStage } from './CloudChatStage'

/**
 * Registers the Wave-2 Cloud Chat stage into Wave-1's `<WorkspaceStage />` seam
 * strictly for `category === 'chat'` models, returning `null` for image/video/audio
 * models so Wave-3 `multimodal-studios` can layer cleanly on top.
 */
registerWorkspaceStageRenderer((props) => {
  if (!props.activeModel || props.activeModel.category !== 'chat') {
    return null
  }
  return <CloudChatStage {...props} />
})
