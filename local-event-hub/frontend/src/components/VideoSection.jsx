import { useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { ytEmbed, ytThumb, ytWatch } from '../utils/format';
import Icon from './Icon';

export default function VideoSection({ videos }) {
  const { t } = useI18n();
  const [playing, setPlaying] = useState('');
  if (!videos?.length) return null;
  return (
    <section className="panel" id="videos">
      <h3>{t('videos')}</h3>
      <div className="video-grid">
        {videos.map((v) => (
          <div key={v.videoId} className="video-card">
            <div className="video-frame">
              {playing === v.videoId ? (
                <iframe src={ytEmbed(v.videoId)} title={v.title} allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowFullScreen loading="lazy" />
              ) : (
                <>
                  <img src={ytThumb(v.videoId)} alt="" loading="lazy" />
                  <button className="video-play" aria-label={`${t('playHere')}: ${v.title}`} onClick={() => setPlaying(v.videoId)}><span><Icon name="play" /></span></button>
                </>
              )}
            </div>
            <div className="video-info">
              <b>{v.title}</b>
              <a className="btn btn-outline btn-sm" href={ytWatch(v.videoId)} target="_blank" rel="noopener noreferrer">{t('watchOnYoutube')}</a>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
