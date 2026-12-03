import { useRef, useState } from 'react';
import { ArrowDownUp, Check, ImagePlus, ScanLine, UploadCloud } from 'lucide-react';
import { ACCEPTED_IMAGE_TYPES, MAX_IMAGE_BYTES } from '../../shared/options';
import type { UploadedItem } from '../types';
import { formatBytes } from '../utils/format';

type Props = { uploaded: UploadedItem | null; onUpload: (uploaded: UploadedItem) => void };

function readDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => { URL.revokeObjectURL(url); resolve({ width: image.naturalWidth, height: image.naturalHeight }); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片无法读取，请换一张试试。')); };
    image.src = url;
  });
}

export default function ImageUploader({ uploaded, onUpload }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState('');

  async function handleFile(file?: File) {
    if (!file) return;
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) { setMessage('请上传 JPG、PNG 或 WEBP 格式的图片。'); return; }
    if (file.size > MAX_IMAGE_BYTES) { setMessage('图片请控制在 10 MB 以内。'); return; }
    try {
      const dimensions = await readDimensions(file);
      setMessage('');
      onUpload({ file, url: URL.createObjectURL(file), ...dimensions });
    } catch (error) { setMessage(error instanceof Error ? error.message : '图片读取失败，请重试。'); }
  }

  function openPicker() { input.current?.click(); }

  if (uploaded) return (
    <div className="uploaded-card">
      <div className="uploaded-image-wrap"><img src={uploaded.url} alt="已上传的核心单品" /><span className="uploaded-badge"><Check size={12} />核心单品</span><button type="button" className="image-edit" onClick={openPicker} aria-label="重新上传单品图片"><ArrowDownUp size={14} /></button></div>
      <div className="uploaded-meta"><span className="uploaded-name" title={uploaded.file.name}>{uploaded.file.name}</span><span className="uploaded-dimensions">{uploaded.width} × {uploaded.height} · {formatBytes(uploaded.file.size)}</span></div>
      <button className="replace-upload" type="button" onClick={openPicker}><ArrowDownUp size={14} /> 重新上传</button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={event => { void handleFile(event.target.files?.[0]); event.target.value = ''; }} hidden />
      {message && <p className="field-error">{message}</p>}
    </div>
  );

  return (
    <div className={`upload-zone ${dragging ? 'is-dragging' : ''}`} role="button" tabIndex={0} onClick={openPicker} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openPicker(); } }} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); void handleFile(event.dataTransfer.files[0]); }}>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={event => { void handleFile(event.target.files?.[0]); event.target.value = ''; }} hidden />
      <div className="upload-icon"><ImagePlus size={22} strokeWidth={1.7} /><span className="upload-plus">+</span></div>
      <p className="upload-title">添加一件心动单品</p>
      <p className="upload-desc">将它拖到这里，或 <span>选择照片</span></p>
      <div className="upload-supported"><ScanLine size={13} /> 清晰、单品可见的照片效果更好</div>
      <span className="upload-format"><UploadCloud size={13} /> JPG · PNG · WEBP，最大 10 MB</span>
      {message && <p className="field-error">{message}</p>}
    </div>
  );
}
