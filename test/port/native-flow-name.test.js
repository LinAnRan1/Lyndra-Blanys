import test from 'node:test'
import assert from 'node:assert/strict'
import { getNativeFlowName, getNativeFlowNameByButtonName, nativeFlowButtonsViolateConstraints } from '../../lib/Utils/native-flow.js'
import { getAdditionalNode, getBizBinaryNode } from '../../lib/WABinary/generic-utils.js'
import { getButtonType } from '../../lib/Socket/messages-send.js'

const flow = (...names) => ({ interactiveMessage: { nativeFlowMessage: { buttons: names.map(name => ({ name, buttonParamsJson: '{}' })) } } })
const nameOf = node => node.content.find(c => c.tag === 'interactive').content[0].attrs.name

test('a plain native flow is named after its first valid button', () => {
  assert.equal(getNativeFlowName(flow('cta_copy')), 'cta_copy')
  assert.equal(getNativeFlowName(flow('cta_url', 'cta_url')), 'cta_url')
  assert.equal(getNativeFlowName(flow('quick_reply', 'quick_reply')), 'quick_reply')
  assert.equal(getNativeFlowName(flow('review_and_pay')), 'order_details')
})

test('mixed for lists that break the grouping rules, carousels, unknown buttons and empty flows', () => {
  assert.equal(getNativeFlowName(flow('quick_reply', 'cta_url')), 'mixed')               // kinds mixed
  assert.equal(getNativeFlowName(flow('cta_url', 'cta_url', 'cta_url', 'cta_url')), 'mixed') // over the limit of 3
  assert.equal(getNativeFlowName(flow('something_new')), 'mixed')                         // unknown
  assert.equal(getNativeFlowName({ interactiveMessage: { nativeFlowMessage: { buttons: [] } } }), 'mixed')
  assert.equal(getNativeFlowName({ interactiveMessage: { carouselMessage: { cards: [{ nativeFlowMessage: { buttons: [{ name: 'cta_url' }] } }] } } }), 'mixed')
  assert.equal(getNativeFlowName({ conversation: 'hi' }), undefined)
  assert.equal(getNativeFlowName({ interactiveMessage: { shopStorefrontMessage: {} } }), undefined)
})

test('a view-once wrapper is looked through', () => {
  assert.equal(getNativeFlowName({ viewOnceMessage: { message: flow('cta_copy') } }), 'cta_copy')
})

test('prototype property names are not flows', () => {
  for (const bad of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    assert.equal(getNativeFlowNameByButtonName(bad), undefined)
    assert.equal(getNativeFlowName(flow(bad)), 'mixed')
    assert.equal(getButtonType(flow(bad)), 'interactive')
    assert.equal(nameOf(getBizBinaryNode(flow(bad))), 'mixed')
  }
})

test('the biz node carries the derived name', () => {
  assert.equal(nameOf(getAdditionalNode('interactive', 'cta_copy')[0]), 'cta_copy')
  assert.equal(nameOf(getAdditionalNode('interactive')[0]), 'mixed')
  assert.equal(nameOf(getBizBinaryNode(flow('cta_copy'))), 'cta_copy')
  assert.equal(nameOf(getBizBinaryNode(flow('quick_reply', 'cta_url'))), 'mixed')
})

test('constraint check is still exported from the old place', async () => {
  const lib = await import('../../lib/index.js')
  assert.equal(typeof lib.nativeFlowButtonsViolateConstraints, 'function')
  assert.equal(nativeFlowButtonsViolateConstraints([{ name: 'quick_reply' }, { name: 'cta_url' }]), true)
})

test('MessageBuilder Button.send names the biz flow after its buttons', async () => {
  const { Button } = await import('../../lib/MessageBuilder/index.js')
  const send = async build => {
    const relayed = []
    const client = { user: { id: '6281@s.whatsapp.net' }, waUploadToServer: async () => ({}), relayMessage: async (jid, message, opts) => relayed.push(opts), logger: { debug() {}, warn() {} } }
    await build(new Button(client)).send('628@s.whatsapp.net')
    return relayed[0].additionalNodes[0].content[0].content[0].attrs.name
  }
  assert.equal(await send(b => b.setBody('x').addCopy('Salin', 'KODE')), 'cta_copy')
  assert.equal(await send(b => b.setBody('x').addReply('Ya', '.ya').addUrl('Web', 'https://a.b')), 'mixed')
})
