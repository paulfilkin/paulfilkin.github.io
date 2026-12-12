// git.filkin.com: renders featured.json (curated by hand) and repos.json (built nightly by the Action).
(function () {
    'use strict';

    const PROFILE = 'https://github.com/paulfilkin';

    // Small element builder.  Text always goes in as textContent, never as HTML.
    function h(tag, attrs, ...children) {
        const el = document.createElement(tag);
        for (const [key, value] of Object.entries(attrs || {})) {
            if (value === null || value === undefined || value === false) continue;
            if (key === 'class') el.className = value;
            else el.setAttribute(key, value);
        }
        for (const child of children.flat()) {
            if (child === null || child === undefined || child === false) continue;
            el.append(child instanceof Node ? child : document.createTextNode(String(child)));
        }
        return el;
    }

    const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const formatDate = iso => iso ? dateFormat.format(new Date(iso)) : '';

    async function getJson(url) {
        const res = await fetch(url, { cache: 'no-cache' });
        if (!res.ok) throw new Error(`${res.status} for ${url}`);
        return res.json();
    }

    function link(label, href, cls) {
        return h('a', { href, class: cls, rel: 'noopener' }, label);
    }

    // A monogram stands in where a project has no icon.
    function badge(item) {
        if (item.image) {
            const img = h('img', { src: item.image, alt: '', width: 56, height: 56, loading: 'lazy' });
            img.onerror = () => img.replaceWith(monogram(item.title));
            return h('div', { class: 'card-icon' }, img);
        }
        return h('div', { class: 'card-icon' }, monogram(item.title));
    }

    function monogram(title) {
        return h('span', { class: 'monogram', 'aria-hidden': 'true' }, title.charAt(0).toUpperCase());
    }

    function featuredCard(item, live) {
        const repoUrl = !item.private && live ? live.url : (!item.private ? `${PROFILE}/${item.repo}` : null);

        const facts = [];
        if (item.status) facts.push(h('li', { class: 'status-chip' }, item.status));
        if (item.platform) facts.push(h('li', null, item.platform));
        if (live && live.language) facts.push(h('li', null, live.language));
        if (live && live.release) facts.push(h('li', null, `${live.release.tag}${live.release.prerelease ? ' (pre-release)' : ''}`));
        if (live && live.pushed) facts.push(h('li', null, `Updated ${formatDate(live.pushed)}`));
        if (item.private) facts.push(h('li', null, 'Private repository'));

        const actions = [];
        if (live && live.release) actions.push(link('Download', live.release.url, 'button primary'));
        if (repoUrl) actions.push(link('Repository', repoUrl, 'button'));
        for (const extra of item.links || []) actions.push(link(extra.label, extra.url, 'button'));

        return h('article', { class: 'card' },
            h('div', { class: 'card-top' },
                badge(item),
                h('div', null,
                    h('h3', null, repoUrl ? link(item.title, repoUrl) : item.title),
                    h('p', { class: 'tagline' }, item.tagline))),
            h('p', { class: 'blurb' }, item.blurb),
            h('ul', { class: 'facts', 'aria-label': 'Details' }, facts),
            actions.length ? h('div', { class: 'actions' }, actions) : null);
    }

    function repoRow(repo) {
        const meta = [];
        if (repo.language) meta.push(h('span', null, repo.language));
        if (repo.release) meta.push(h('span', null, repo.release.tag));
        meta.push(h('span', null, formatDate(repo.pushed)));

        const labels = [];
        if (repo.fork) labels.push(h('span', { class: 'label' }, 'Fork'));
        if (repo.archived) labels.push(h('span', { class: 'label' }, 'Archived'));

        const row = h('li', { class: 'row' },
            h('div', { class: 'row-main' },
                h('div', { class: 'row-title' }, link(repo.name, repo.url), labels),
                h('p', { class: 'row-desc' }, repo.description || 'No description.')),
            h('div', { class: 'row-meta' }, meta));
        row.dataset.search = [repo.name, repo.description, repo.language, ...(repo.topics || [])].join(' ').toLowerCase();
        return row;
    }

    function renderHeader(config) {
        document.getElementById('intro').textContent = config.intro || '';

        const steps = document.getElementById('how-steps');
        for (const step of config.howIWork || []) steps.append(h('li', null, step));
        if (config.howIWorkLink) {
            document.getElementById('how-link').append(
                link(config.howIWorkLink.label, `${PROFILE}/${config.howIWorkLink.repo}`, 'button'));
        }
    }

    function renderFeatured(config, byName) {
        const target = document.getElementById('featured');
        for (const item of config.featured || []) target.append(featuredCard(item, byName.get(item.repo)));
    }

    function renderGroups(config, repos) {
        const target = document.getElementById('groups');
        target.replaceChildren();

        const skip = new Set([...(config.hidden || []), ...(config.featured || []).map(f => f.repo)]);
        const remaining = repos.filter(r => !skip.has(r.name));

        const assigned = new Map();
        for (const group of config.groups || []) for (const name of group.repos) assigned.set(name, group.title);

        // Forks go to their own group whatever the config says; anything unassigned goes to Other.
        const order = [...(config.groups || []).map(g => g.title), config.otherGroupTitle, config.forksGroupTitle];
        const buckets = new Map(order.map(title => [title, []]));
        for (const repo of remaining) {
            const title = repo.fork ? config.forksGroupTitle : (assigned.get(repo.name) || config.otherGroupTitle);
            buckets.get(title).push(repo);
        }

        for (const [title, list] of buckets) {
            if (!list.length) continue;
            target.append(h('section', { class: 'group' },
                h('h3', null, title, h('span', { class: 'count' }, ` ${list.length}`)),
                h('ul', { class: 'rows' }, list.map(repoRow))));
        }
        target.append(h('p', { class: 'status', id: 'no-match', hidden: true }, 'No repositories match.'));
    }

    function wireFilter() {
        const input = document.getElementById('filter');
        input.addEventListener('input', () => {
            const terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
            let shown = 0;
            for (const group of document.querySelectorAll('.group')) {
                let inGroup = 0;
                for (const row of group.querySelectorAll('.row')) {
                    const match = terms.every(t => row.dataset.search.includes(t));
                    row.hidden = !match;
                    if (match) inGroup++;
                }
                group.hidden = inGroup === 0;
                shown += inGroup;
            }
            document.getElementById('no-match').hidden = shown > 0;
        });
    }

    async function main() {
        let config;
        try {
            config = await getJson('featured.json');
        } catch (error) {
            console.error(error);
            document.getElementById('groups').replaceChildren(
                h('p', { class: 'status' }, 'The page failed to load.  Everything is on ', link('my GitHub profile', PROFILE), '.'));
            return;
        }
        renderHeader(config);

        // Without repos.json the featured cards still show, from featured.json alone.
        let repos = [];
        try {
            repos = (await getJson('repos.json')).repos || [];
        } catch (error) {
            console.error(error);
        }
        const byName = new Map(repos.map(r => [r.name, r]));
        renderFeatured(config, byName);

        if (repos.length) {
            renderGroups(config, repos);
            wireFilter();
        } else {
            document.getElementById('groups').replaceChildren(
                h('p', { class: 'status' }, 'The repository list is unavailable.  Everything is on ', link('my GitHub profile', PROFILE), '.'));
        }
    }

    main();
})();
