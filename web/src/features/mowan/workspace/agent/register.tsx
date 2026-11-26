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
import { MessageArtifactRenderer } from '../artifacts/ArtifactRenderer'
import {
  registerChatComposerSlot,
  registerChatMessageArtifactRenderer,
} from '../chat/extensions'
import { AgentToolbarPills } from './AgentToolbarPills'

/**
 * Registers Wave-3 `chat-agent-enhancements` slots into Wave-2 seams:
 * - Composer toolbar pills (`高级设置`, `长期记忆`, `技能广场`)
 * - Rich assistant artifact renderers (`markmap`, 12-type `vchart`, stoppable `html_sandbox`, `document`)
 */
registerChatComposerSlot({
  id: 'mowan-agentkit-pills',
  order: 40,
  render: (ctx) => <AgentToolbarPills ctx={ctx} />,
})

registerChatMessageArtifactRenderer('mowan-agentkit-artifacts', (ctx) => (
  <MessageArtifactRenderer {...ctx} />
))
