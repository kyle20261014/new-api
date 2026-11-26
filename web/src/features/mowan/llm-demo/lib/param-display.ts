import type { DemoLanguage } from '../i18n/messages'
import type { ParamField } from '../types'
import { ZH_TW_CHAR_MAP } from './param-zh-tw'

type Localized = Record<Exclude<DemoLanguage, 'zhCN' | 'zhTW'>, string>

const tuple = (
  en: string,
  fr: string,
  ru: string,
  ja: string,
  vi: string
): Localized => ({ en, fr, ru, ja, vi })

/** Source parameter labels are source records; only their rendered text is localized. */
const LABELS: Record<string, Localized> = {
  'GIF 帧数': tuple(
    'GIF frames',
    'Images GIF',
    'Кадры GIF',
    'GIF フレーム数',
    'Số khung GIF'
  ),
  分辨率: tuple(
    'Resolution',
    'Résolution',
    'Разрешение',
    '解像度',
    'Độ phân giải'
  ),
  图片格式: tuple(
    'Image format',
    'Format d’image',
    'Формат изображения',
    '画像形式',
    'Định dạng ảnh'
  ),
  图片比例: tuple(
    'Image ratio',
    'Format d’image',
    'Пропорции',
    '画像比率',
    'Tỷ lệ ảnh'
  ),
  图片质量: tuple(
    'Image quality',
    'Qualité d’image',
    'Качество изображения',
    '画質',
    'Chất lượng ảnh'
  ),
  声音性别: tuple(
    'Voice gender',
    'Genre de voix',
    'Пол голоса',
    '声の性別',
    'Giới tính giọng'
  ),
  复杂度: tuple(
    'Complexity',
    'Complexité',
    'Сложность',
    '複雑さ',
    'Độ phức tạp'
  ),
  审核强度: tuple(
    'Moderation',
    'Modération',
    'Модерация',
    'モデレーション',
    'Kiểm duyệt'
  ),
  思考等级: tuple(
    'Thinking level',
    'Niveau de réflexion',
    'Уровень мышления',
    '思考レベル',
    'Mức suy luận'
  ),
  情感: tuple('Emotion', 'Émotion', 'Эмоция', '感情', 'Cảm xúc'),
  情绪: tuple('Emotion', 'Émotion', 'Эмоция', '感情', 'Cảm xúc'),
  提示词: tuple('Prompt', 'Prompt', 'Промпт', 'プロンプト', 'Prompt'),
  提示词优化: tuple(
    'Prompt optimization',
    'Optimisation du prompt',
    'Оптимизация промпта',
    'プロンプト最適化',
    'Tối ưu prompt'
  ),
  数量: tuple('Count', 'Nombre', 'Количество', '数量', 'Số lượng'),
  模型版本: tuple(
    'Model version',
    'Version du modèle',
    'Версия модели',
    'モデル版',
    'Phiên bản'
  ),
  模型风格: tuple(
    'Model style',
    'Style du modèle',
    'Стиль модели',
    'モデルスタイル',
    'Phong cách'
  ),
  每帧时长: tuple(
    'Frame duration',
    'Durée par image',
    'Длительность кадра',
    '1コマの長さ',
    'Thời lượng khung'
  ),
  比特率: tuple('Bitrate', 'Débit', 'Битрейт', 'ビットレート', 'Bitrate'),
  混乱度: tuple('Chaos', 'Chaos', 'Хаос', 'カオス', 'Độ hỗn loạn'),
  '版本/质量': tuple(
    'Version / quality',
    'Version / qualité',
    'Версия / качество',
    '版 / 品質',
    'Phiên bản / chất lượng'
  ),
  生成模式: tuple(
    'Generation mode',
    'Mode de génération',
    'Режим генерации',
    '生成モード',
    'Chế độ tạo'
  ),
  画幅比例: tuple(
    'Aspect ratio',
    'Format',
    'Соотношение сторон',
    'アスペクト比',
    'Tỷ lệ khung'
  ),
  画质: tuple('Quality', 'Qualité', 'Качество', '画質', 'Chất lượng'),
  画面宽高比: tuple(
    'Aspect ratio',
    'Format',
    'Соотношение сторон',
    'アスペクト比',
    'Tỷ lệ khung'
  ),
  联网搜索: tuple(
    'Web search',
    'Recherche web',
    'Веб-поиск',
    'ウェブ検索',
    'Tìm web'
  ),
  背景: tuple('Background', 'Arrière-plan', 'Фон', '背景', 'Nền'),
  自定义比例宽: tuple(
    'Custom ratio width',
    'Largeur personnalisée',
    'Ширина пропорции',
    '比率の幅',
    'Chiều rộng tỷ lệ'
  ),
  自定义比例高: tuple(
    'Custom ratio height',
    'Hauteur personnalisée',
    'Высота пропорции',
    '比率の高さ',
    'Chiều cao tỷ lệ'
  ),
  视频时长: tuple(
    'Video duration',
    'Durée vidéo',
    'Длительность видео',
    '動画の長さ',
    'Thời lượng video'
  ),
  语调: tuple('Tone', 'Ton', 'Тон', 'トーン', 'Tông giọng'),
  语速: tuple('Speed', 'Vitesse', 'Скорость', '速度', 'Tốc độ'),
  质量: tuple('Quality', 'Qualité', 'Качество', '品質', 'Chất lượng'),
  质量模式: tuple(
    'Quality mode',
    'Mode qualité',
    'Режим качества',
    '品質モード',
    'Chế độ chất lượng'
  ),
  输出格式: tuple(
    'Output format',
    'Format de sortie',
    'Формат вывода',
    '出力形式',
    'Định dạng đầu ra'
  ),
  采样率: tuple(
    'Sample rate',
    'Fréquence',
    'Частота',
    'サンプルレート',
    'Tần số mẫu'
  ),
  音效: tuple(
    'Sound effect',
    'Effet sonore',
    'Звуковой эффект',
    '効果音',
    'Hiệu ứng âm'
  ),
  音频格式: tuple(
    'Audio format',
    'Format audio',
    'Аудиоформат',
    '音声形式',
    'Định dạng âm thanh'
  ),
  风格: tuple('Style', 'Style', 'Стиль', 'スタイル', 'Phong cách'),
  语言: tuple('Language', 'Langue', 'Язык', '言語', 'Ngôn ngữ'),
  对口型: tuple(
    'Lip sync',
    'Synchro labiale',
    'Липсинк',
    'リップシンク',
    'Khớp môi'
  ),
  字幕: tuple('Subtitles', 'Sous-titres', 'Субтитры', '字幕', 'Phụ đề'),
  错峰模式: tuple(
    'Off-peak',
    'Heures creuses',
    'Непик',
    'オフピーク',
    'Giờ thấp điểm'
  ),
  多镜头: tuple(
    'Multi-shot',
    'Plans multiples',
    'Мультикадр',
    'マルチショット',
    'Nhiều cảnh'
  ),
  帧率: tuple(
    'Frame rate',
    'Fréquence',
    'Частота кадров',
    'フレームレート',
    'Tốc độ khung'
  ),
  源类型: tuple(
    'Source type',
    'Type de source',
    'Тип источника',
    'ソース種別',
    'Loại nguồn'
  ),
  参考链接: tuple(
    'Reference link',
    'Lien de référence',
    'Референс-ссылка',
    '参照リンク',
    'Liên kết tham chiếu'
  ),
  保留原声: tuple(
    'Keep audio',
    'Conserver l’audio',
    'Сохранить звук',
    '音声を保持',
    'Giữ âm thanh'
  ),
  朝向: tuple('Orientation', 'Orientation', 'Ориентация', '向き', 'Hướng'),
  风格化: tuple(
    'Stylization',
    'Stylisation',
    'Стилизация',
    'スタイル化',
    'Cách điệu'
  ),
  透明背景: tuple(
    'Transparent background',
    'Fond transparent',
    'Прозрачный фон',
    '透過背景',
    'Nền trong suốt'
  ),
}

const HINTS: Record<string, Localized> = {
  referenceLink: tuple(
    'Saved and echoed locally only; no external network request is sent.',
    'Enregistré et restitué localement uniquement ; aucune requête réseau externe n’est envoyée.',
    'Сохраняется и отображается только локально; внешние сетевые запросы не выполняются.',
    'ローカルに保存・表示するだけで、外部ネットワークへのリクエストは送信しません。',
    'Chỉ lưu và hiển thị cục bộ; không gửi yêu cầu mạng bên ngoài.'
  ),
  count: tuple(
    'How many results to generate.',
    'Nombre de résultats à générer.',
    'Сколько результатов создать.',
    '生成する数を指定します。',
    'Số kết quả cần tạo.'
  ),
  version: tuple(
    'Faster or higher fidelity; channels may price tiers differently.',
    'Plus rapide ou plus fidèle ; les tarifs varient selon le canal.',
    'Быстрее или качественнее; цена зависит от канала.',
    '速度重視か高品質かを選びます。',
    'Nhanh hơn hoặc chất lượng cao hơn.'
  ),
  ratio: tuple(
    'Output aspect ratio. Adaptive lets the model choose it.',
    'Format de sortie. Adaptatif laisse le modèle choisir.',
    'Пропорции вывода. «Адаптивно» выбирает модель.',
    '出力比率。自動はモデルが選択します。',
    'Tỷ lệ đầu ra. Tự động để mô hình chọn.'
  ),
  ratioWidth: tuple(
    'Width used by a custom aspect ratio.',
    'Largeur du format personnalisé.',
    'Ширина своих пропорций.',
    'カスタム比率の幅。',
    'Chiều rộng tỷ lệ tùy chỉnh.'
  ),
  ratioHeight: tuple(
    'Height used by a custom aspect ratio.',
    'Hauteur du format personnalisé.',
    'Высота своих пропорций.',
    'カスタム比率の高さ。',
    'Chiều cao tỷ lệ tùy chỉnh.'
  ),
  resolution: tuple(
    'Output resolution tier. Higher tiers cost more.',
    'Niveau de résolution. Les niveaux élevés coûtent plus.',
    'Уровень разрешения. Выше — дороже.',
    '出力解像度。高いほど高コストです。',
    'Mức độ phân giải; cao hơn tốn hơn.'
  ),
  quality: tuple(
    'Rendering quality; higher takes longer.',
    'Qualité de rendu ; plus élevé prend plus de temps.',
    'Качество рендеринга; выше — дольше.',
    '描画品質。高いほど時間がかかります。',
    'Chất lượng kết xuất; cao hơn lâu hơn.'
  ),
  qualityMode: tuple(
    'Standard or high-quality rendering.',
    'Rendu standard ou haute qualité.',
    'Стандартный или высококачественный рендеринг.',
    '標準または高品質の描画。',
    'Kết xuất tiêu chuẩn hoặc chất lượng cao.'
  ),
  style: tuple(
    'Style preset applied to the output.',
    'Préréglage de style appliqué.',
    'Стилевой пресет для результата.',
    '出力に適用するスタイル。',
    'Phong cách áp dụng cho đầu ra.'
  ),
  styleMode: tuple(
    'Choose the Midjourney or Niji illustration style.',
    'Style Midjourney ou illustration Niji.',
    'Стиль Midjourney или Niji.',
    'Midjourney か Niji の画風。',
    'Phong cách Midjourney hoặc Niji.'
  ),
  transparent: tuple(
    'PNG transparency. Requires a compatible channel.',
    'Transparence PNG, selon les canaux compatibles.',
    'Прозрачность PNG; нужен подходящий канал.',
    'PNG の透過。対応チャネルが必要です。',
    'Nền trong PNG; cần kênh hỗ trợ.'
  ),
  background: tuple(
    'Background handling for the generated image.',
    'Gestion de l’arrière-plan généré.',
    'Обработка фона изображения.',
    '生成画像の背景処理。',
    'Xử lý nền ảnh tạo.'
  ),
  chaos: tuple(
    'Higher values allow more unexpected variation.',
    'Des valeurs élevées augmentent la variation.',
    'Больше значения — больше вариаций.',
    '高いほど変化が大きくなります。',
    'Giá trị cao tạo nhiều biến thể.'
  ),
  complexity: tuple(
    'Prompt complexity budget.',
    'Complexité du prompt.',
    'Сложность промпта.',
    'プロンプトの複雑さ。',
    'Độ phức tạp prompt.'
  ),
  moderation: tuple(
    'How strictly the provider filters content.',
    'Niveau de filtrage du fournisseur.',
    'Строгость фильтрации.',
    'コンテンツフィルターの強さ。',
    'Mức lọc nội dung.'
  ),
  thinking: tuple(
    'Trade speed for deeper reasoning.',
    'Privilégie la vitesse ou la réflexion.',
    'Скорость или глубина рассуждения.',
    '速度か深い推論かを選びます。',
    'Đánh đổi tốc độ và suy luận.'
  ),
  format: tuple(
    'Container or file format for the output.',
    'Format de sortie.',
    'Формат выходного файла.',
    '出力ファイル形式。',
    'Định dạng tệp đầu ra.'
  ),
  gifFrames: tuple(
    'Number of frames in the GIF.',
    'Nombre d’images du GIF.',
    'Количество кадров GIF.',
    'GIF のフレーム数。',
    'Số khung hình GIF.'
  ),
  gifInterval: tuple(
    'Delay between GIF frames.',
    'Délai entre les images.',
    'Задержка между кадрами.',
    'GIF のコマ間隔。',
    'Khoảng cách giữa khung.'
  ),
  mjQuality: tuple(
    'Midjourney quality and detail budget.',
    'Qualité et détail Midjourney.',
    'Качество и детализация Midjourney.',
    'Midjourney の品質。',
    'Chất lượng Midjourney.'
  ),
  promptOptimize: tuple(
    'Rewrite the prompt for the selected model.',
    'Réécrit le prompt pour le modèle.',
    'Оптимизировать промпт.',
    'プロンプトを最適化します。',
    'Tối ưu prompt cho mô hình.'
  ),
  stylization: tuple(
    'How strongly the model stylizes the result.',
    'Intensité de stylisation.',
    'Степень стилизации.',
    'スタイル化の強さ。',
    'Mức cách điệu.'
  ),
  webSearch: tuple(
    'Allow a local simulated web search.',
    'Autorise une recherche web simulée.',
    'Разрешить локальный веб-поиск.',
    'ローカル検索を許可します。',
    'Cho phép tìm web mô phỏng.'
  ),
  aspect: tuple(
    'Aspect ratio for the video.',
    'Format de la vidéo.',
    'Соотношение сторон видео.',
    '動画のアスペクト比。',
    'Tỷ lệ khung video.'
  ),
  duration: tuple(
    'Generated video length.',
    'Durée de la vidéo générée.',
    'Длительность видео.',
    '動画の長さ。',
    'Thời lượng video.'
  ),
  mode: tuple(
    'Controls how the model consumes references.',
    'Mode de référence du modèle.',
    'Режим использования референсов.',
    '参照の使い方を選びます。',
    'Cách dùng ảnh tham chiếu.'
  ),
  emotion: tuple(
    'Emotional delivery for speech.',
    'Émotion de la voix.',
    'Эмоциональная окраска.',
    '音声の感情。',
    'Cảm xúc giọng nói.'
  ),
  gender: tuple(
    'Voice gender or automatic selection.',
    'Genre de voix ou automatique.',
    'Пол голоса или авто.',
    '声の性別または自動。',
    'Giới tính giọng hoặc tự động.'
  ),
  speed: tuple(
    'Speech speed multiplier.',
    'Multiplicateur de vitesse.',
    'Множитель скорости.',
    '話速の倍率。',
    'Hệ số tốc độ.'
  ),
  tone: tuple(
    'Pitch character of the voice.',
    'Tonalité de la voix.',
    'Тональность голоса.',
    '声のトーン。',
    'Sắc thái giọng.'
  ),
  soundEffect: tuple(
    'Optional local sound treatment.',
    'Effet sonore local optionnel.',
    'Локальный звуковой эффект.',
    'ローカル効果音。',
    'Hiệu ứng âm cục bộ.'
  ),
  bitrate: tuple(
    'Encoded audio bitrate.',
    'Débit audio encodé.',
    'Битрейт аудио.',
    '音声ビットレート。',
    'Bitrate âm thanh.'
  ),
  sampleRate: tuple(
    'Audio sampling frequency.',
    'Fréquence d’échantillonnage.',
    'Частота дискретизации.',
    'サンプリング周波数。',
    'Tần số lấy mẫu.'
  ),
  prompt: tuple(
    'Describe the subject, scene, style, and mood.',
    'Décrivez le sujet, la scène et le style.',
    'Опишите объект, сцену и стиль.',
    '被写体・場面・スタイルを入力します。',
    'Mô tả chủ thể, bối cảnh và phong cách.'
  ),
}

/** Common enum display terms. Fixed identifiers such as 16:9, 1K, MP3 are preserved. */
const OPTIONS: Record<string, Localized> = {
  自适应: tuple('Adaptive', 'Adaptatif', 'Адаптивно', '自動', 'Tự động'),
  自动: tuple('Auto', 'Auto', 'Авто', '自動', 'Tự động'),
  自定义数量: tuple(
    'Custom count',
    'Nombre personnalisé',
    'Своё количество',
    'カスタム数',
    'Số lượng tùy chỉnh'
  ),
  自定义比例: tuple(
    'Custom ratio',
    'Format personnalisé',
    'Свои пропорции',
    'カスタム比率',
    'Tỷ lệ tùy chỉnh'
  ),
  关闭: tuple('Off', 'Désactivé', 'Выкл.', 'オフ', 'Tắt'),
  开启: tuple('On', 'Activé', 'Вкл.', 'オン', 'Bật'),
  关闭搜索: tuple(
    'Search off',
    'Recherche désactivée',
    'Поиск выкл.',
    '検索オフ',
    'Tắt tìm kiếm'
  ),
  联网搜索: tuple(
    'Web search',
    'Recherche web',
    'Веб-поиск',
    'ウェブ検索',
    'Tìm web'
  ),
  无: tuple('None', 'Aucun', 'Нет', 'なし', 'Không'),
  默认: tuple(
    'Default',
    'Par défaut',
    'По умолчанию',
    'デフォルト',
    'Mặc định'
  ),
  标准: tuple('Standard', 'Standard', 'Стандарт', '標準', 'Tiêu chuẩn'),
  标准版: tuple(
    'Standard',
    'Standard',
    'Стандартная',
    '標準版',
    'Bản tiêu chuẩn'
  ),
  标准模式: tuple(
    'Standard mode',
    'Mode standard',
    'Стандартный режим',
    '標準モード',
    'Chế độ tiêu chuẩn'
  ),
  高品质模式: tuple(
    'High-quality mode',
    'Mode haute qualité',
    'Режим высокого качества',
    '高品質モード',
    'Chế độ chất lượng cao'
  ),
  专业模式: tuple(
    'Professional mode',
    'Mode professionnel',
    'Профессиональный режим',
    'プロモード',
    'Chế độ chuyên nghiệp'
  ),
  视频参考: tuple(
    'Video reference',
    'Référence vidéo',
    'Видеореференс',
    '動画参照',
    'Tham chiếu video'
  ),
  编辑视频: tuple(
    'Edit video',
    'Modifier la vidéo',
    'Редактировать видео',
    '動画を編集',
    'Chỉnh sửa video'
  ),
  与图片一致: tuple(
    'Match image',
    'Comme l’image',
    'Как на изображении',
    '画像に合わせる',
    'Theo ảnh'
  ),
  与视频一致: tuple(
    'Match video',
    'Comme la vidéo',
    'Как в видео',
    '動画に合わせる',
    'Theo video'
  ),
  保留原声: tuple(
    'Keep original audio',
    'Conserver l’audio original',
    'Сохранить исходный звук',
    '元の音声を保持',
    'Giữ âm thanh gốc'
  ),
  不选择预设: tuple(
    'No preset',
    'Aucun préréglage',
    'Без пресета',
    'プリセットなし',
    'Không đặt trước'
  ),
  真人写实: tuple(
    'Photorealistic',
    'Photoréaliste',
    'Фотореализм',
    '実写風',
    'Chân thực'
  ),
  动漫: tuple('Anime', 'Anime', 'Аниме', 'アニメ', 'Anime'),
  中文: tuple('Chinese', 'Chinois', 'Китайский', '中国語', 'Tiếng Trung'),
  英文: tuple('English', 'Anglais', 'Английский', '英語', 'Tiếng Anh'),
  保持原帧率: tuple(
    'Keep source FPS',
    'Fréquence source',
    'Исходный FPS',
    '元のフレームレート',
    'Giữ FPS gốc'
  ),
  保持原分辨率: tuple(
    'Keep source resolution',
    'Résolution source',
    'Исходное разрешение',
    '元の解像度',
    'Giữ độ phân giải gốc'
  ),
  自然: tuple('Natural', 'Naturel', 'Естественный', '自然', 'Tự nhiên'),
  电影感: tuple(
    'Cinematic',
    'Cinématographique',
    'Кинематограф',
    '映画的',
    'Điện ảnh'
  ),
  'AI 生成视频': tuple(
    'AI-generated video',
    'Vidéo générée par IA',
    'Видео, созданное ИИ',
    'AI 生成動画',
    'Video do AI tạo'
  ),
  实拍视频: tuple(
    'Live-action video',
    'Vidéo filmée',
    'Реальное видео',
    '実写動画',
    'Video quay thật'
  ),
  增强版: tuple(
    'Enhanced',
    'Améliorée',
    'Улучшенная',
    '高品質版',
    'Bản nâng cao'
  ),
  极速版: tuple('Turbo', 'Turbo', 'Турбо', '高速版', 'Bản tốc độ'),
  高速版: tuple(
    'High-speed',
    'Version rapide',
    'Скоростная',
    '高速版',
    'Bản tốc độ cao'
  ),
  专业版: tuple(
    'Professional',
    'Professionnelle',
    'Профессиональная',
    'プロ版',
    'Bản chuyên nghiệp'
  ),
  快速: tuple('Fast', 'Rapide', 'Быстро', '高速', 'Nhanh'),
  深度: tuple('Deep', 'Approfondi', 'Глубоко', '深い', 'Sâu'),
  低: tuple('Low', 'Faible', 'Низкий', '低', 'Thấp'),
  中: tuple('Medium', 'Moyen', 'Средний', '中', 'Trung bình'),
  高: tuple('High', 'Élevé', 'Высокий', '高', 'Cao'),
  超高: tuple('Ultra', 'Ultra', 'Ультра', '超高', 'Siêu cao'),
  极致: tuple('Extreme', 'Extrême', 'Максимум', '極致', 'Cực cao'),
  高质量: tuple(
    'High quality',
    'Haute qualité',
    'Высокое качество',
    '高品質',
    'Chất lượng cao'
  ),
  高清: tuple('HD', 'HD', 'HD', 'HD', 'HD'),
  极速: tuple('Turbo', 'Turbo', 'Турбо', '高速', 'Turbo'),
  宽松: tuple('Relaxed', 'Souple', 'Мягкая', '緩め', 'Nới lỏng'),
  透明: tuple('Transparent', 'Transparent', 'Прозрачный', '透明', 'Trong suốt'),
  不透明: tuple('Opaque', 'Opaque', 'Непрозрачный', '不透明', 'Đục'),
  要透明背景: tuple(
    'Transparent background',
    'Fond transparent',
    'Прозрачный фон',
    '透過背景',
    'Nền trong suốt'
  ),
  不要透明背景: tuple(
    'No transparent background',
    'Fond opaque',
    'Без прозрачности',
    '透過なし',
    'Không nền trong'
  ),
  歌曲模式: tuple(
    'Song mode',
    'Mode chanson',
    'Режим песни',
    '歌曲モード',
    'Chế độ bài hát'
  ),
  纯音乐模式: tuple(
    'Instrumental mode',
    'Mode instrumental',
    'Инструментал',
    'インストモード',
    'Chế độ nhạc nền'
  ),
  男声: tuple(
    'Male voice',
    'Voix masculine',
    'Мужской голос',
    '男性ボイス',
    'Giọng nam'
  ),
  女声: tuple(
    'Female voice',
    'Voix féminine',
    'Женский голос',
    '女性ボイス',
    'Giọng nữ'
  ),
  水平: tuple('Horizontal', 'Horizontal', 'Горизонтально', '水平', 'Ngang'),
  垂直: tuple('Vertical', 'Vertical', 'Вертикально', '垂直', 'Dọc'),
  数字人: tuple(
    'Digital human',
    'Humain numérique',
    'Цифровой человек',
    'デジタルヒューマン',
    'Người số'
  ),
  文生: tuple(
    'Text to video',
    'Texte vers vidéo',
    'Текст в видео',
    'テキスト動画',
    'Văn bản thành video'
  ),
  参考生: tuple(
    'Reference to video',
    'Référence vers vidéo',
    'Референс в видео',
    '参照動画',
    'Tham chiếu thành video'
  ),
  视频续写: tuple(
    'Video extension',
    'Prolongation vidéo',
    'Продление видео',
    '動画延長',
    'Nối dài video'
  ),
  视频编辑: tuple(
    'Video edit',
    'Montage vidéo',
    'Редактирование видео',
    '動画編集',
    'Chỉnh sửa video'
  ),
  角色替换: tuple(
    'Character replacement',
    'Remplacement de personnage',
    'Замена персонажа',
    'キャラ置換',
    'Thay nhân vật'
  ),
  动作控制: tuple(
    'Motion control',
    'Contrôle du mouvement',
    'Управление движением',
    '動作制御',
    'Điều khiển chuyển động'
  ),
  全能参考: tuple(
    'Omni reference',
    'Référence omni',
    'Универсальный референс',
    '全能参照',
    'Tham chiếu toàn năng'
  ),
  解说漫: tuple(
    'Narrated comic',
    'Comic narratif',
    'Комментированный комикс',
    'ナレーション漫画',
    'Truyện có lời'
  ),
  超分: tuple(
    'Upscale',
    'Agrandissement',
    'Апскейл',
    '高画質化',
    'Nâng cấp ảnh'
  ),
  音乐MV: tuple(
    'Music video',
    'Clip musical',
    'Музыкальный клип',
    'ミュージックビデオ',
    'MV âm nhạc'
  ),
  首帧: tuple(
    'First frame',
    'Première image',
    'Первый кадр',
    '最初のコマ',
    'Khung đầu'
  ),
  首尾帧: tuple(
    'First and last frame',
    'Première et dernière image',
    'Первый и последний кадр',
    '最初と最後のコマ',
    'Khung đầu và cuối'
  ),
  电话失真: tuple('Telephone', 'Téléphone', 'Телефон', '電話', 'Điện thoại'),
  电音: tuple('Electronic', 'Électronique', 'Электроника', '電子音', 'Điện tử'),
  礼堂广播: tuple('Hall broadcast', 'Salle', 'Зал', 'ホール放送', 'Phòng lớn'),
  空旷回音: tuple('Echo', 'Écho', 'Эхо', 'エコー', 'Vang'),
  低沉: tuple('Deep', 'Grave', 'Низкий', '低め', 'Trầm'),
  偏低: tuple(
    'Low-ish',
    'Plutôt grave',
    'Ниже среднего',
    'やや低め',
    'Hơi trầm'
  ),
  偏高: tuple(
    'High-ish',
    'Plutôt aigu',
    'Выше среднего',
    'やや高め',
    'Hơi cao'
  ),
  明亮: tuple('Bright', 'Clair', 'Яркий', '明るめ', 'Sáng'),
  害怕: tuple('Fear', 'Peur', 'Страх', '恐怖', 'Sợ'),
  平静: tuple('Calm', 'Calme', 'Спокойствие', '平静', 'Bình tĩnh'),
  开心: tuple('Happy', 'Joie', 'Радость', '喜び', 'Vui'),
  悲伤: tuple('Sad', 'Tristesse', 'Грусть', '悲しみ', 'Buồn'),
  惊讶: tuple('Surprise', 'Surprise', 'Удивление', '驚き', 'Ngạc nhiên'),
  愤怒: tuple('Angry', 'Colère', 'Гнев', '怒り', 'Giận'),
  'MJ 写实模式': tuple(
    'MJ realistic',
    'MJ réaliste',
    'MJ реализм',
    'MJ リアル',
    'MJ thực tế'
  ),
  'Niji 动漫模式': tuple(
    'Niji anime',
    'Niji anime',
    'Niji аниме',
    'Niji アニメ',
    'Niji anime'
  ),
  'Raw 原始': tuple('Raw', 'Brut', 'Raw', 'Raw', 'Raw'),
  'GIF 动图': tuple(
    'GIF animation',
    'Animation GIF',
    'GIF-анимация',
    'GIF アニメ',
    'GIF động'
  ),
  'SVG 矢量图': tuple(
    'SVG vector',
    'Vecteur SVG',
    'Вектор SVG',
    'SVG ベクター',
    'Vector SVG'
  ),
  透明背景: tuple(
    'Transparent background',
    'Fond transparent',
    'Прозрачный фон',
    '透過背景',
    'Nền trong suốt'
  ),
  '极速 Turbo': tuple('Turbo', 'Turbo', 'Турбо', 'ターボ', 'Turbo'),
  '高清 HD': tuple('HD', 'HD', 'HD', 'HD', 'HD'),
  'V4.5 最新（推荐）': tuple(
    'V4.5 Latest (recommended)',
    'V4.5 Dernière (recommandé)',
    'V4.5 Последняя (рекоменд.)',
    'V4.5 最新（推奨）',
    'V4.5 Mới nhất (khuyến nghị)'
  ),
}

const RATIO_LABELS: Record<string, Localized> = {
  超长竖幅: tuple(
    'Extra-tall portrait',
    'Portrait très allongé',
    'Сверхдлинный портрет',
    '超縦長',
    'Dọc siêu dài'
  ),
  超宽横幅: tuple(
    'Ultra-wide banner',
    'Bannière très large',
    'Сверхширокий баннер',
    '超ワイドバナー',
    'Biểu ngữ siêu rộng'
  ),
  超宽横版: tuple(
    'Ultra-wide landscape',
    'Paysage très large',
    'Сверхширокий альбомный',
    '超ワイド横',
    'Ngang siêu rộng'
  ),
  超长竖版: tuple(
    'Extra-tall portrait',
    'Portrait très allongé',
    'Сверхдлинный портрет',
    '超縦長',
    'Dọc siêu dài'
  ),
  手机竖屏: tuple(
    'Phone portrait',
    'Mobile portrait',
    'Телефон портрет',
    'スマホ縦',
    'Điện thoại dọc'
  ),
  超宽屏: tuple(
    'Ultra-wide screen',
    'Écran très large',
    'Сверхширокий экран',
    '超ワイド画面',
    'Màn hình siêu rộng'
  ),
  超竖版: tuple(
    'Extra-tall portrait',
    'Portrait très allongé',
    'Сверхдлинный портрет',
    '超縦長',
    'Dọc siêu dài'
  ),
  超横版: tuple(
    'Extra-wide landscape',
    'Paysage très large',
    'Сверхширокий альбомный',
    '超横長',
    'Ngang siêu rộng'
  ),
  极竖版: tuple(
    'Extra-tall portrait',
    'Portrait extrême',
    'Максимально длинный портрет',
    '極縦',
    'Dọc tối đa'
  ),
  极横版: tuple(
    'Extra-wide landscape',
    'Paysage extrême',
    'Максимально широкий альбомный',
    '極横',
    'Ngang tối đa'
  ),
  影院宽幅: tuple(
    'Cinema wide',
    'Cinéma large',
    'Кинематограф',
    'シネマワイド',
    'Điện ảnh rộng'
  ),
  横版: tuple('Landscape', 'Paysage', 'Альбомный', '横', 'Ngang'),
  横屏: tuple('Landscape', 'Paysage', 'Альбомный', '横', 'Ngang'),
  竖版: tuple('Portrait', 'Portrait', 'Портретный', '縦', 'Dọc'),
  竖屏: tuple('Portrait', 'Portrait', 'Портретный', '縦', 'Dọc'),
  宽屏: tuple('Wide', 'Large', 'Широкий', 'ワイド', 'Rộng'),
  超宽: tuple(
    'Ultra wide',
    'Très large',
    'Сверхширокий',
    '超ワイド',
    'Siêu rộng'
  ),
  超长: tuple(
    'Extra tall',
    'Très haut',
    'Сверхдлинный',
    '超ロング',
    'Siêu dài'
  ),
  正方形: tuple('Square', 'Carré', 'Квадрат', '正方形', 'Vuông'),
}

const QUALITY_LABELS: Record<string, Localized> = {
  标清: tuple('SD', 'SD', 'SD', 'SD', 'SD'),
  高清: tuple('HD', 'HD', 'HD', 'HD', 'HD'),
  超清: tuple('UHD', 'UHD', 'UHD', 'UHD', 'UHD'),
  超高清: tuple('Ultra HD', 'Ultra HD', 'Ultra HD', 'Ultra HD', 'Ultra HD'),
  极速: tuple('Turbo', 'Turbo', 'Турбо', 'ターボ', 'Turbo'),
  快速: tuple('Fast', 'Rapide', 'Быстро', '高速', 'Nhanh'),
  标准: tuple('Standard', 'Standard', 'Стандарт', '標準', 'Tiêu chuẩn'),
  写实: tuple('Realistic', 'Réaliste', 'Реалистичный', 'リアル', 'Thực tế'),
  轻微: tuple('Slight', 'Léger', 'Слегка', 'わずか', 'Nhẹ'),
  默认: tuple(
    'Default',
    'Par défaut',
    'По умолчанию',
    'デフォルト',
    'Mặc định'
  ),
  中等: tuple('Medium', 'Moyen', 'Средний', '中', 'Trung bình'),
  强烈: tuple('Strong', 'Fort', 'Сильный', '強め', 'Mạnh'),
  极强: tuple(
    'Very strong',
    'Très fort',
    'Очень сильный',
    '非常に強い',
    'Rất mạnh'
  ),
  极致: tuple('Extreme', 'Extrême', 'Максимум', '極致', 'Cực cao'),
  稳定: tuple('Stable', 'Stable', 'Стабильный', '安定', 'Ổn định'),
  轻微变化: tuple(
    'Slight change',
    'Léger changement',
    'Слабое изменение',
    'わずかな変化',
    'Thay đổi nhẹ'
  ),
  中等变化: tuple(
    'Medium change',
    'Changement moyen',
    'Среднее изменение',
    '中程度の変化',
    'Thay đổi vừa'
  ),
  大变化: tuple(
    'Large change',
    'Grand changement',
    'Сильное изменение',
    '大きな変化',
    'Thay đổi lớn'
  ),
  最大变化: tuple(
    'Maximum change',
    'Changement maximal',
    'Максимальное изменение',
    '最大の変化',
    'Thay đổi tối đa'
  ),
}

const VOICE_CATEGORY_LABELS: Record<string, Localized> = {
  通用场景: tuple('General', 'Général', 'Общее', '汎用', 'Tổng quát'),
  角色扮演: tuple(
    'Role-play',
    'Jeu de rôle',
    'Ролевые',
    'ロールプレイ',
    'Nhập vai'
  ),
  视频配音: tuple(
    'Video voice-over',
    'Voix off vidéo',
    'Озвучка видео',
    '動画ナレーション',
    'Lồng tiếng video'
  ),
  多语种: tuple(
    'Multilingual',
    'Multilingue',
    'Многоязычные',
    '多言語',
    'Đa ngôn ngữ'
  ),
  教育场景: tuple('Education', 'Éducation', 'Образование', '教育', 'Giáo dục'),
  客服场景: tuple(
    'Customer service',
    'Service client',
    'Поддержка',
    'カスタマーサービス',
    'Chăm sóc khách hàng'
  ),
  有声阅读: tuple(
    'Audiobooks',
    'Livres audio',
    'Аудиокниги',
    'オーディオブック',
    'Sách nói'
  ),
}

const localize = (
  entry: Localized | undefined,
  language: DemoLanguage
): string | null => {
  if (!entry || language === 'zhCN' || language === 'zhTW') return null
  return entry[language]
}

const TRADITIONAL_PHRASES: Array<[string, string]> = [
  ['分辨率', '解析度'],
  ['图片', '圖片'],
  ['视频', '影片'],
  ['音频', '音訊'],
  ['质量', '品質'],
  ['默认', '預設'],
  ['自定义', '自訂'],
  ['联网', '網路'],
  ['网络', '網路'],
  ['搜索', '搜尋'],
  ['提示词', '提示詞'],
  ['采样率', '取樣率'],
  ['比特率', '位元率'],
  ['希区柯克', '希區考克'],
  ['文件', '檔案'],
  ['保存', '儲存'],
  ['设置', '設定'],
  ['生成模式', '生成模式'],
]

const toTraditional = (value: string): string => {
  let result = value
  for (const [source, target] of TRADITIONAL_PHRASES) {
    result = result.split(source).join(target)
  }
  return [...result].map((char) => ZH_TW_CHAR_MAP[char] ?? char).join('')
}

function recommendationSuffix(language: DemoLanguage): string {
  if (language === 'ja') return '（推奨）'
  if (language === 'ru') return ' (рекоменд.)'
  if (language === 'fr') return ' (recommandé)'
  if (language === 'vi') return ' (khuyến nghị)'
  return ' (recommended)'
}

function noteSuffix(
  language: DemoLanguage,
  note: 'experimental' | 'cd' | 'high'
): string {
  if (language === 'fr') {
    if (note === 'experimental') return 'expérimental'
    if (note === 'cd') return 'qualité CD'
    return 'haute qualité'
  }
  if (language === 'ru') {
    if (note === 'experimental') return 'экспериментальный'
    if (note === 'cd') return 'качество CD'
    return 'высокое качество'
  }
  if (language === 'ja') {
    if (note === 'experimental') return '実験'
    if (note === 'cd') return 'CD品質'
    return '高品質'
  }
  if (language === 'vi') {
    if (note === 'experimental') return 'thử nghiệm'
    if (note === 'cd') return 'chất lượng CD'
    return 'chất lượng cao'
  }
  if (note === 'cd') return 'CD quality'
  if (note === 'high') return 'high quality'
  return 'experimental'
}

const localizedCount = (
  value: string,
  language: DemoLanguage
): string | null => {
  if (language === 'zhCN' || language === 'zhTW') return null
  const count = value.match(/^(\d+)条$/)
  if (count) {
    const number = count[1]
    if (language === 'fr') {
      return `${number} élément${number === '1' ? '' : 's'}`
    }
    if (language === 'ru') return `${number} шт.`
    if (language === 'ja') return `${number}件`
    if (language === 'vi') return `${number} mục`
    return `${number} ${number === '1' ? 'item' : 'items'}`
  }
  const seconds = value.match(/^(\d+)秒$/)
  if (seconds) {
    if (language === 'ru') return `${seconds[1]} с`
    if (language === 'ja') return `${seconds[1]}秒`
    if (language === 'vi') return `${seconds[1]} giây`
    return `${seconds[1]}s`
  }
  const frames = value.match(/^(\d+) 帧$/)
  if (frames) {
    if (language === 'fr') return `${frames[1]} images`
    if (language === 'ru') return `${frames[1]} кадров`
    if (language === 'ja') return `${frames[1]} コマ`
    if (language === 'vi') return `${frames[1]} khung`
    return `${frames[1]} frames`
  }
  const milliseconds = value.match(/^(\d+) 毫秒$/)
  if (milliseconds) {
    if (language === 'ru') return `${milliseconds[1]} мс`
    if (language === 'ja') return `${milliseconds[1]} ミリ秒`
    if (language === 'vi') return `${milliseconds[1]} ms`
    return `${milliseconds[1]} ms`
  }
  return null
}

export function paramLabel(field: ParamField, language: DemoLanguage): string {
  if (language === 'zhCN') return field.label
  if (language === 'zhTW') return toTraditional(field.label)
  return localize(LABELS[field.label], language) ?? field.label
}

export function paramHint(field: ParamField, language: DemoLanguage): string {
  if (language === 'zhCN') return field.hint ?? ''
  if (language === 'zhTW') return toTraditional(field.hint ?? '')
  return localize(HINTS[field.key], language) ?? field.hint ?? ''
}

export function allowedParamOptions(
  field: ParamField,
  values: Record<string, string>
): string[] {
  for (const rule of field.optionsWhen ?? []) {
    if (rule.when.values.includes(values[rule.when.key] ?? '')) {
      return rule.options
    }
  }
  return field.options
}

const structuredOption = (
  value: string,
  language: DemoLanguage
): string | null => {
  const numeric = /^(\d+(?:\.\d+)?K?)\s+(.+)$/.exec(value)
  if (numeric) {
    const translated = localize(QUALITY_LABELS[numeric[2]], language)
    if (translated) return `${numeric[1]} ${translated}`
  }
  const resolution = /^(\d+(?:\.\d+)?K)\s+(.+)$/.exec(value)
  const prefix = resolution ? `${resolution[1]} ` : ''
  const rest = resolution ? resolution[2] : value
  const normalized = rest.replaceAll(
    /[（(]\s*(\d+(?:\.\d+)?:\d+(?:\.\d+)?)\s*[)）]/g,
    '$1'
  )
  const ratio = /(\d+(?:\.\d+)?:\d+(?:\.\d+)?)/.exec(normalized)
  const descriptor = Object.keys(RATIO_LABELS)
    .sort((a, b) => b.length - a.length)
    .find((key) => normalized.includes(key))
  if (ratio && descriptor) {
    const translated = localize(RATIO_LABELS[descriptor], language)
    if (translated) {
      const ratioFirst =
        normalized.indexOf(ratio[1]) < normalized.indexOf(descriptor)
      return `${prefix}${ratioFirst ? `${ratio[1]} ${translated}` : `${translated} ${ratio[1]}`}`
    }
  }
  if (descriptor) {
    const translated = localize(RATIO_LABELS[descriptor], language)
    if (translated) return `${prefix}${translated}`
  }
  return null
}

export function paramOption(value: string, language: DemoLanguage): string {
  if (language === 'zhCN') return value
  if (language === 'zhTW') return toTraditional(value)
  const exact = localize(OPTIONS[value], language)
  if (exact) return exact
  const counted = localizedCount(value, language)
  if (counted) return counted
  const structured = structuredOption(value, language)
  let result = structured ?? value
  result = result.replaceAll('（推荐）', recommendationSuffix(language))
  result = result.replaceAll(
    '（实验）',
    ` (${noteSuffix(language, 'experimental')})`
  )
  result = result.replaceAll('（CD 品质）', ` (${noteSuffix(language, 'cd')})`)
  result = result.replaceAll('（高品质）', ` (${noteSuffix(language, 'high')})`)
  return result
}

const MATERIAL_LABELS: Record<string, Localized> = {
  参考图: tuple(
    'Reference image',
    'Image de référence',
    'Референс-изображение',
    '参照画像',
    'Ảnh tham chiếu'
  ),
  参考视频: tuple(
    'Reference video',
    'Vidéo de référence',
    'Референс-видео',
    '参照動画',
    'Video tham chiếu'
  ),
  参考音频: tuple(
    'Reference audio',
    'Audio de référence',
    'Референс-аудио',
    '参照音声',
    'Âm thanh tham chiếu'
  ),
  首帧: tuple(
    'First frame',
    'Première image',
    'Первый кадр',
    '最初のフレーム',
    'Khung đầu'
  ),
  尾帧: tuple(
    'Last frame',
    'Dernière image',
    'Последний кадр',
    '最後のフレーム',
    'Khung cuối'
  ),
  人像形象: tuple(
    'Person image',
    'Image de personne',
    'Изображение человека',
    '人物画像',
    'Ảnh nhân vật'
  ),
  参考图片: tuple(
    'Reference image',
    'Image de référence',
    'Референс-изображение',
    '参照画像',
    'Ảnh tham chiếu'
  ),
  音频文件: tuple(
    'Audio file',
    'Fichier audio',
    'Аудиофайл',
    '音声ファイル',
    'Tệp âm thanh'
  ),
  '文档/链接': tuple(
    'Document / link',
    'Document / lien',
    'Документ / ссылка',
    '文書 / リンク',
    'Tài liệu / liên kết'
  ),
  资产: tuple('Assets', 'Ressources', 'Ресурсы', '素材', 'Tài sản'),
  口型参考: tuple(
    'Lip reference',
    'Référence labiale',
    'Референс губ',
    '口元参照',
    'Tham chiếu khẩu hình'
  ),
  '人物/风格参考图': tuple(
    'Character / style image',
    'Image personnage / style',
    'Персонаж / стиль',
    '人物・スタイル画像',
    'Ảnh nhân vật / phong cách'
  ),
  歌曲音频: tuple(
    'Song audio',
    'Audio de la chanson',
    'Аудио песни',
    '楽曲音声',
    'Âm thanh bài hát'
  ),
  数字人图片: tuple(
    'Digital human image',
    'Image d’humain numérique',
    'Изображение цифрового человека',
    'デジタルヒューマン画像',
    'Hình người số'
  ),
  配音音频: tuple(
    'Voiceover audio',
    'Audio de doublage',
    'Аудио озвучки',
    'ナレーション音声',
    'Âm thanh lồng tiếng'
  ),
  原视频: tuple(
    'Source video',
    'Vidéo source',
    'Исходное видео',
    '元動画',
    'Video gốc'
  ),
  角色图片: tuple(
    'Character image',
    'Image de personnage',
    'Изображение персонажа',
    'キャラクター画像',
    'Hình nhân vật'
  ),
  动作视频: tuple(
    'Motion video',
    'Vidéo de mouvement',
    'Видео движения',
    'モーション動画',
    'Video chuyển động'
  ),
  人物图片: tuple(
    'Person image',
    'Image de personne',
    'Изображение человека',
    '人物画像',
    'Hình người'
  ),
  目标视频: tuple(
    'Target video',
    'Vidéo cible',
    'Целевое видео',
    '対象動画',
    'Video đích'
  ),
  待超分视频: tuple(
    'Source video',
    'Vidéo source',
    'Исходное видео',
    '元動画',
    'Video gốc'
  ),
  首段视频: tuple(
    'Source video',
    'Vidéo source',
    'Исходное видео',
    '元動画',
    'Video gốc'
  ),
  可选尾帧: tuple(
    'Optional last frame',
    'Dernière image facultative',
    'Необязательный кадр',
    '任意の最終フレーム',
    'Khung cuối tùy chọn'
  ),
}

export function materialLabel(value: string, language: DemoLanguage): string {
  if (language === 'zhCN') return value
  if (language === 'zhTW') return toTraditional(value)
  return localize(MATERIAL_LABELS[value], language) ?? value
}

export function cameraPresetLabel(
  value: string,
  language: DemoLanguage
): string {
  const presets: Record<string, Localized> = {
    推镜: tuple('Push in', 'Avant', 'Наезд', '寄り', 'Đẩy vào'),
    拉镜: tuple('Pull out', 'Recul', 'Отъезд', '引き', 'Kéo ra'),
    横摇: tuple('Pan', 'Panoramique', 'Панорама', 'パン', 'Quay ngang'),
    纵摇: tuple(
      'Tilt',
      'Travelling vertical',
      'Наклон',
      'ティルト',
      'Quay dọc'
    ),
    移镜: tuple('Tracking', 'Travelling', 'Тревеллинг', '移動', 'Theo dõi'),
    环绕: tuple('Orbit', 'Orbite', 'Облёт', '周回', 'Xoay quanh'),
    跟随: tuple('Follow', 'Suivi', 'Следование', '追従', 'Bám theo'),
    升降: tuple('Crane', 'Grue', 'Кран', 'クレーン', 'Cần cẩu'),
    手持: tuple(
      'Handheld',
      'Caméra à la main',
      'Ручная камера',
      '手持ち',
      'Cầm tay'
    ),
    希区柯克变焦: tuple(
      'Dolly zoom',
      'Travelling compensé',
      'Долли-зум',
      'ドリーズーム',
      'Zoom dolly'
    ),
    低角度: tuple(
      'Low angle',
      'Contre-plongée',
      'Нижний ракурс',
      'ローアングル',
      'Góc thấp'
    ),
    俯拍: tuple('Top down', 'Plongée', 'Сверху', '俯瞰', 'Từ trên cao'),
  }
  if (language === 'zhTW') return toTraditional(value)
  return localize(presets[value], language) ?? value
}

export function voiceCategoryLabel(
  value: string,
  language: DemoLanguage
): string {
  if (language === 'zhCN') return value
  if (language === 'zhTW') return toTraditional(value)
  return localize(VOICE_CATEGORY_LABELS[value], language) ?? value
}
