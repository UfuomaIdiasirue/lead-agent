import test from 'node:test';import assert from 'node:assert/strict';
import { dedupeSortNews, isJobPostingNews, normalizeNewsTitle, normalizeNewsUrl, type NewsItem } from './news';
import { sortSoonestFirst } from './predictions';

const item=(p:Partial<NewsItem>):NewsItem=>({id:p.id??p.url??'x',title:'Story',url:'https://example.com/a',source:'Src',date:'2026-12-30',snippet:'',kind:'topic',...p});

test('news dedupe: same normalised url or title, newest kept',()=>{
  const out=dedupeSortNews([
    item({id:'1',title:'Acme raises funding!',url:'https://www.example.com/a/?utm_source=x',date:'2026-12-29'}),
    item({id:'2',title:'Acme raises funding - Tech Daily',url:'http://example.com/other',date:'2026-12-30',snippet:'Fuller copy'}),
    item({id:'3',title:'Different story',url:'https://example.com/a#top',date:'2026-12-28'}),
    item({id:'4',title:'Beta launches product',url:'https://example.com/b',date:'2026-12-27'}),
  ]);
  assert.deepEqual(out.map(i=>i.id),['2','4']);
  assert.equal(normalizeNewsTitle('Acme Raises Funding! - Tech Daily'),'acme raises funding');
  assert.equal(normalizeNewsUrl('https://www.Example.com/A/?utm_medium=x&b=2&a=1#frag'),'example.com/a?a=1&b=2');
});

test('news: job listings out, hiring news stays',()=>{
  assert.equal(isJobPostingNews(item({title:'Senior Backend Engineer at Acme',url:'https://www.linkedin.com/jobs/view/123',snippet:'Remote, full-time. Apply now.'})),true);
  assert.equal(isJobPostingNews(item({title:'Product Manager',url:'https://boards.greenhouse.io/acme/jobs/456',snippet:'Job description'})),true);
  assert.equal(isJobPostingNews(item({title:'We are hiring a designer',url:'https://acme.example/careers/designer',snippet:'Apply here'})),true);
  assert.equal(isJobPostingNews(item({title:'Acme is hiring 500 workers after funding round',url:'https://news.example/acme-hiring',snippet:'The company said hiring follows expansion.'})),false);
  assert.equal(isJobPostingNews(item({title:'Acme launches new hiring product for HR teams',url:'https://news.example/acme-launch',snippet:'New feature for recruiters.'})),false);
  const out=dedupeSortNews([
    item({id:'job',title:'Sales Representative at Acme',url:'https://indeed.com/viewjob?jk=1',snippet:'Apply now, salary listed'}),
    item({id:'news',title:'Acme raises funding and plans hiring',url:'https://news.example/acme',snippet:'Expansion news'}),
  ]);
  assert.deepEqual(out.map(i=>i.id),['news']);
});

test('home closing soon: grants + opportunities combined, 1-day first',()=>{
  const combined=sortSoonestFirst([
    {label:'Grant closing in a week',days:7},
    {label:'Opportunity closing tomorrow',days:1},
    {label:'Grant already past',days:-3},
    {label:'Opportunity in three days',days:3},
  ]);
  assert.deepEqual(combined.map(c=>c.label),[
    'Opportunity closing tomorrow','Opportunity in three days',
    'Grant closing in a week','Grant already past',
  ]);
});
