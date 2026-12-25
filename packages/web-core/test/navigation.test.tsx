import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  Link,
  matchPath,
  NavLink,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from '../src/navigation';
import { createMemoryRouter, Outlet, RouterProvider } from '../src/testing/memory-router';
import { openPath } from '../src/testing/next-navigation';
import { useLeaveGuard } from '../src/use-leave-guard';

function Where() {
  const { pathname, search, state } = useLocation();
  return <output>{JSON.stringify({ url: pathname + search, state })}</output>;
}

const where = () => JSON.parse(screen.getByRole('status').textContent) as unknown;

describe('Link and useNavigate', () => {
  it('carries state to the target page only', () => {
    render(
      <>
        <Link to="/movies/1" state={{ returnTo: '/movies?page=2' }}>
          Open
        </Link>
        <Link to="/movies">List</Link>
        <Where />
      </>,
    );
    fireEvent.click(screen.getByText('Open'));
    expect(where()).toEqual({ url: '/movies/1', state: { returnTo: '/movies?page=2' } });
    fireEvent.click(screen.getByText('List'));
    expect(where()).toEqual({ url: '/movies', state: null });
  });

  it('drops an older state when the same page is opened without one', () => {
    function Page() {
      const navigate = useNavigate();
      return (
        <>
          <button onClick={() => navigate('/a', { state: { n: 1 } })}>With state</button>
          <button onClick={() => navigate({ pathname: '/b', search: 'q=1' }, { replace: true })}>
            Other
          </button>
          <button onClick={() => navigate('/a')}>Without state</button>
          <Where />
        </>
      );
    }
    render(<Page />);
    fireEvent.click(screen.getByText('With state'));
    expect(where()).toEqual({ url: '/a', state: { n: 1 } });
    fireEvent.click(screen.getByText('Other'));
    expect(where()).toEqual({ url: '/b?q=1', state: null });
    fireEvent.click(screen.getByText('Without state'));
    expect(where()).toEqual({ url: '/a', state: null });
  });
});

describe('useSearchParams', () => {
  it('accepts an object or an updater and keeps the path', () => {
    openPath('/movies?page=2&genre=drama');
    function Page() {
      const [params, setParams] = useSearchParams();
      return (
        <>
          <button
            onClick={() =>
              setParams(
                (prev) => {
                  prev.delete('page');
                  return prev;
                },
                { replace: true },
              )
            }
          >
            First page
          </button>
          <button onClick={() => setParams({ genre: ['a', 'b'] })}>Two</button>
          <p>{params.getAll('genre').join('+')}</p>
          <Where />
        </>
      );
    }
    render(<Page />);
    fireEvent.click(screen.getByText('First page'));
    expect(where()).toMatchObject({ url: '/movies?genre=drama' });
    fireEvent.click(screen.getByText('Two'));
    expect(screen.getByText('a+b')).toBeInTheDocument();
  });
});

describe('path matching', () => {
  it('reads decoded route params', () => {
    openPath('/movies/m%E1%BA%AFt-bi%E1%BA%BFc', '/movies/:slug');
    function Page() {
      return <p>{useParams<{ slug: string }>().slug}</p>;
    }
    render(<Page />);
    expect(screen.getByText('mắt-biếc')).toBeInTheDocument();
  });

  it('matches whole segments', () => {
    expect(matchPath('/users/:id', '/users/7')?.params).toEqual({ id: '7' });
    expect(matchPath('/users', '/users/7')).toBeNull();
    expect(matchPath({ path: '/users', end: false }, '/users/7')).not.toBeNull();
    expect(matchPath({ path: '/users', end: false }, '/users-old')).toBeNull();
  });

  it('marks the active link', () => {
    openPath('/movies/7');
    render(
      <>
        <NavLink to="/movies" className={({ isActive }) => (isActive ? 'on' : 'off')}>
          Movies
        </NavLink>
        <NavLink to="/movies" end>
          Exact
        </NavLink>
      </>,
    );
    expect(screen.getByText('Movies')).toHaveClass('on');
    expect(screen.getByText('Movies')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Exact')).not.toHaveAttribute('aria-current');
  });
});

describe('useLeaveGuard', () => {
  function Editor({ dirty }: { dirty: boolean }) {
    const guard = useLeaveGuard(dirty);
    return (
      <>
        <Link to="/away" state={{ from: 'editor' }}>
          Leave
        </Link>
        {guard.state === 'blocked' && (
          <>
            <button onClick={guard.proceed}>Yes</button>
            <button onClick={guard.reset}>Stay</button>
          </>
        )}
        <Where />
      </>
    );
  }

  it('holds a link until the user confirms', () => {
    openPath('/editor');
    render(<Editor dirty />);
    fireEvent.click(screen.getByText('Leave'));
    expect(where()).toMatchObject({ url: '/editor' });
    fireEvent.click(screen.getByText('Stay'));
    expect(screen.queryByText('Yes')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Leave'));
    fireEvent.click(screen.getByText('Yes'));
    expect(where()).toEqual({ url: '/away', state: { from: 'editor' } });
  });

  it('warns before the tab closes only while there are changes', () => {
    const { rerender } = render(<Editor dirty />);
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(true);
    rerender(<Editor dirty={false} />);
    expect(leave()).toBe(false);
  });
});

describe('session on the server', () => {
  it('renders the loading state', async () => {
    const { renderToString } = await import('react-dom/server');
    const { useSession } = await import('../src/session');
    const Status = () => <p>{useSession().status}</p>;
    vi.stubGlobal('window', undefined);
    try {
      expect(renderToString(<Status />)).toContain('loading');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('test router', () => {
  it('renders the matching route inside its layout', () => {
    const router = createMemoryRouter(
      [
        {
          element: (
            <div data-testid="layout">
              <Outlet />
            </div>
          ),
          children: [{ path: '/movies/:slug', element: <Slug /> }],
        },
        { path: '*', element: <p>Missing</p> },
      ],
      { initialEntries: [{ pathname: '/movies/dune', state: { a: 1 } }] },
    );
    render(<RouterProvider router={router} />);
    expect(screen.getByTestId('layout')).toHaveTextContent('dune');
    expect(router.state.location.state).toEqual({ a: 1 });
    act(() => router.navigate('/nowhere'));
    expect(screen.getByText('Missing')).toBeInTheDocument();
  });
});

function Slug() {
  return <p>{useParams<{ slug: string }>().slug}</p>;
}
