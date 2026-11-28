import {useEffect, useState} from 'react';
import type {Reader} from './reader';
import type {VisualEvidence} from './types';

export function EvidenceCrop({reader, visual, chinese = false, label = text => text}: {chinese?: boolean; label?: (text: string) => string; reader: Reader; visual: VisualEvidence}) {
  const [image, setImage] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    let url = '';
    setImage('');
    setFailed(false);
    void reader.cropEvidence(visual).then(blob => {
      if (disposed) return;
      url = URL.createObjectURL(blob);
      setImage(url);
    }).catch(() => {
      if (!disposed) setFailed(true);
    });
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [reader, visual]);

  return <figure className="finding-evidence">
    <figcaption>{label(visual.label)}</figcaption>
    {image ? <img src={image} alt={label(visual.label)} /> :
      <p role="status">{failed ? 'Preview unavailable. Open the original PDF below.' : 'Loading evidence from the PDF…'}</p>}
    {visual.note && <details className="evidence-note">
      <summary>{chinese ? '如何读图表' : 'How to read this evidence'}</summary><p>{label(visual.note)}</p>
    </details>}
    <div className="finding-evidence-actions">
      {image && <a href={image} target="_blank" rel="noopener">{chinese ? '放大' : 'Enlarge'} ↗</a>}
      <button className="quiet" onClick={() => reader.showPdfLocation(visual.page, visual.box)}>
        {chinese ? '查看原文 · 第' : 'View in PDF · p.'} {visual.page}{chinese && ' 页'}
      </button>
    </div>
  </figure>;
}
