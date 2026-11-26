import { mediaScope, type MediaEditProps } from './media-edit-model'
import { MediaImageEditor } from './media-image-editor'
import { MediaVideoEditor } from './media-video-editor'

import '../../source-media-edit-image.css'
import '../../source-media-edit-video.css'
import '../../source-media-edit-shared.css'
import '../../source-media-edit-adapter.css'

export function MediaEditWorkspace(props: MediaEditProps) {
  if (props.id !== 'imageedit' && props.id !== 'videoerase') return null
  const video = props.id === 'videoerase'
  return (
    <div
      className={`source-media-edit-root ie-root ${video ? 've-root' : ''}`}
      {...mediaScope(props, video ? 'VideoErase' : 'ImageEdit')}
      aria-busy={!!props.readOnly}
    >
      {video ? (
        <MediaVideoEditor {...props} />
      ) : (
        <MediaImageEditor {...props} />
      )}
    </div>
  )
}
