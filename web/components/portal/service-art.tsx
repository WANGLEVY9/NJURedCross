import { SignArt } from './campus-symbol';

// The same symbols identify each destination on signs, service lists and forms.
export const graphics = {
  '/submit': () => <SignArt name="submit" />,
  '/photos': () => <SignArt name="photos" />,
  '/tasks': () => <SignArt name="tasks" />,
  '/showcase': () => <SignArt name="showcase" />,
  '/materials/borrow': () => <SignArt name="borrow" />,
  '/materials/return': () => <SignArt name="returns" />,
  '/materials/reimburse': () => <SignArt name="budget" />,
  '/materials/rooms': () => <SignArt name="rooms" />,
  '/status': () => <SignArt name="status" />,
  '/events': () => <SignArt name="events" />,
  '/about': () => <SignArt name="welcome" />,
};
