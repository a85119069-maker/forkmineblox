# Downloads Modrinth mods and their required dependencies for Forge 1.20.1.
import hashlib, json, os, sys, urllib.parse, urllib.request

API = 'https://api.modrinth.com/v2'
done = set()


def get(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'forkmineblox-ci'})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def install(project=None, version=None):
    if version:
        chosen = json.loads(get(f'{API}/version/{version}'))
    else:
        query = urllib.parse.urlencode(
            {'loaders': '["forge"]', 'game_versions': '["1.20.1"]'}
        )
        found = json.loads(get(f'{API}/project/{project}/version?{query}'))
        if not found:
            sys.exit(f'No Forge 1.20.1 version for {project}')
        chosen = max(found, key=lambda v: v['date_published'])
    if chosen['project_id'] in done:
        return
    done.add(chosen['project_id'])
    file = next((f for f in chosen['files'] if f['primary']), chosen['files'][0])
    data = get(file['url'])
    assert hashlib.sha512(data).hexdigest() == file['hashes']['sha512']
    with open(os.path.join('server/mods', file['filename']), 'wb') as out:
        out.write(data)
    print('installed', file['filename'], chosen['version_number'])
    for dep in chosen['dependencies']:
        if dep['dependency_type'] == 'required':
            install(dep['project_id'], dep['version_id'])


os.makedirs('server/mods', exist_ok=True)
for slug in sys.argv[1:]:
    install(slug)
