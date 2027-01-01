'use client';

import { useState } from 'react';
import { ArrowRight, BookOpen, UsersRound } from 'lucide-react';
import guide from '@/components/portal/illustrations/guide-games.webp';
import campusArt from '../../../../../public/app/portal/game-covers/campus.webp';
import cityArt from '../../../../../public/app/portal/game-covers/city.webp';
import volunteersArt from '../../../../../public/app/portal/game-covers/volunteers.webp';
import pavilionArt from '../../../../../public/app/portal/game-covers/pavilion.webp';
import tilesArt from '../../../../../public/app/portal/game-covers/tiles.webp';
import windowArt from '../../../../../public/app/portal/game-covers/window.webp';
import knightArt from '../../../../../public/app/portal/game-covers/knight.webp';
import shieldArt from '../../../../../public/app/portal/game-covers/shield.webp';
import stormArt from '../../../../../public/app/portal/game-covers/storm.webp';
import observerArt from '../../../../../public/app/portal/game-covers/observer.webp';
import { Modal } from '@/components/ui/overlay';
import { ButtonLink } from '@/components/ui/button';
import { GAME_SCENES, GAME_MODES, gamesForMode, type GameArt, type PlazaGame, type GameMode } from '@njuredcross/shared/plaza-games';
import '../../../../../public/styles/game-shelf.css';

// Bundle the public artwork with Next so the game shelf works independently
// of the host's photo storage. Keep the portal mascot on the UNO ticket.
const covers = {
  campus: campusArt, gege: guide, city: cityArt, volunteers: volunteersArt,
  pavilion: pavilionArt, tiles: tilesArt, window: windowArt, knight: knightArt,
  shield: shieldArt, storm: stormArt, observer: observerArt,
} satisfies Record<GameArt, typeof guide>;

// A zero-height foreground can miss WebKit's lazy-loading threshold after rotation.
function Picture({ name, layer }: { name: GameArt; layer: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt="" className={layer} src={covers[name].src}
      width={covers[name].width} height={covers[name].height} loading="lazy"
      decoding="async" draggable={false} onError={event => { event.currentTarget.hidden = true; }} />
  );
}

function GameCover({ game }: { game: PlazaGame }) {
  const [background, foreground] = GAME_SCENES[game.id];
  return (
    <div className="game-print" data-game={game.id} aria-hidden="true">
      <Picture layer="game-print__landscape" name={background} />
      <div className="game-print__scene">
        {game.id === 'uno' && (
          <div className="game-print__fan"><i>5</i><i>8</i><i>+2</i></div>
        )}
        {game.id === 'avalon' && <Picture layer="game-print__back" name="shield" />}
        <div className="game-print__focus"><Picture layer="game-print__piece" name={foreground} /></div>
      </div>
    </div>
  );
}

function PlayLink({ game }: { game: PlazaGame }) {
  return (
    <ButtonLink className="game-print__play" variant="primary" href={game.href} iconAfter={ArrowRight}
      aria-label={`进入游戏，${game.title}`}>进入<span className="game-ticket__long">游戏</span></ButtonLink>
  );
}

export function GameShelf() {
  const [mode, setMode] = useState<GameMode>('all');
  const [guide, setGuide] = useState<PlazaGame | null>(null);
  const visible = gamesForMode(mode);

  return (
    <section className="game-shelf" id="games" aria-labelledby="game-heading">
      <div className="folio-heading game-shelf__heading">
        <div className="game-shelf__title">
          <h2 id="game-heading">校园桌游</h2>
          <span>{mode === 'solo' ? '一个人也能和电脑玩' : '无需登录，选一款就能玩'}</span>
        </div>
        <div className="game-shelf__filters" role="group" aria-label="按游玩方式筛选">
          {GAME_MODES.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={mode === key}
              onClick={() => setMode(key)} aria-controls="campus-games">{label}</button>
          ))}
        </div>
      </div>
      <span className="sr-only" role="status">共 {visible.length} 款游戏</span>
      <div className="game-shelf__grid" id="campus-games">
        {visible.map(game => (
          <article className="game-ticket" key={game.id} id={`${game.id}-entry`} data-game={game.id}
            aria-labelledby={`${game.id}-name`}>
            <GameCover game={game} />
            <div className="game-ticket__body">
              <div className="game-ticket__meta">
                <span>{game.kind}</span><span><UsersRound size={15} aria-hidden />{mode === 'solo' ? '1 人' : game.seats}</span>
              </div>
              <h3 id={`${game.id}-name`}>{game.title}</h3>
              <p>{game.summary}</p>
              <div className="game-ticket__actions">
                <button className="game-ticket__rules" type="button" aria-haspopup="dialog"
                  aria-label={`${game.title}玩法说明`} onClick={() => setGuide(game)}>
                  <BookOpen size={16} aria-hidden /><span>玩法<span className="game-ticket__long">说明</span></span>
                </button>
                <PlayLink game={game} />
              </div>
            </div>
          </article>
        ))}
      </div>
      {guide && (
        <Modal open title={guide.title} eyebrow={`${guide.subtitle} · ${mode === 'solo' ? '单人练习' : guide.seats}`}
          className="game-guide" width={500} onOpenChange={open => { if (!open) setGuide(null); }}
          footer={<PlayLink game={guide} />}>
          <GameCover game={guide} />
          <ol className="game-guide__steps">{guide.tips.map(tip => <li key={tip}>{tip}</li>)}</ol>
          <p className="game-guide__note">{guide.note}</p>
        </Modal>
      )}
    </section>
  );
}
