"""Launch the existing forms locally with one synthetic gateway identity."""
import argparse
from wsgiref.simple_server import make_server

from procurement import application


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('database')
    parser.add_argument('actor', choices=('lin','chen','bo','mei','lan','jun','fang','yan'))
    parser.add_argument('--port', type=int, default=8010)
    args = parser.parse_args()
    service = application(args.database)

    def gateway(env, respond):
        env['REMOTE_USER'] = args.actor
        return service(env, respond)

    with make_server('127.0.0.1', args.port, gateway) as server:
        print(f'http://127.0.0.1:{args.port}  {args.actor}', flush=True)
        server.serve_forever()
