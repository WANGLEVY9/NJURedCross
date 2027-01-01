import { PLAZA_GAMES } from '@njuredcross/shared/plaza-games';
import observer from '../../../../../public/assets/climate/portraits/observer.webp';
import '../../../../../public/styles/game-loading.css';

const game = PLAZA_GAMES.find(item => item.id === 'climate')!;

export default function ClimateLoading() {
  return (
    <div className="game-loading" data-game={game.id} data-game-loading="1">
      <a className="game-loading__back" href="/community#games">返回校园桌游</a>
      <div className="game-loading__center">
        <div className="game-loading__series">校园桌游</div>
        <div className="game-loading__cards" aria-hidden="true">
          <span className="game-loading__portrait">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={observer.src} width={observer.width} height={observer.height} alt="" />
          </span>
        </div>
        <h1 className="game-loading__title">{game.title}</h1>
        <div className="game-loading__status" role="status">正在准备游戏</div>
      </div>
    </div>
  );
}
