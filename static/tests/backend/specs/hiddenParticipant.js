'use strict';

const assert = require('assert').strict;
const ConversationGroupManager = require('../../../../conversationGroupManager');

describe('Conversation in a hidden pad', function () {
  let manager;
  let state;

  beforeEach(async function () {
    manager = new ConversationGroupManager({}, ({conversationState}) => {
      state = conversationState;
    });
  });

  afterEach(async function () { manager.destroy(); });

  it('releases HOLD and the conversation when the speaker hides the pad', async function () {
    manager.handleSpeakingStateChange('a', true);
    manager.setHold('a', true);
    manager.setHidden('a', true);
    assert.equal(state.states.a, 'standby');
    assert.equal(state.monologue, null);
    assert.deepEqual(state.held, []);
    assert.deepEqual(state.hidden, ['a']);
    manager.handleSpeakingStateChange('a', true);
    manager.setHold('a', true);
    manager.handleDesignation('b', 'a');
    manager.handleDesignation('a', 'b');
    assert.deepEqual(state.groups, []);
    assert.equal(state.states.a, 'standby');
    assert.deepEqual(state.held, []);
    manager.setHidden('a', false);
    assert.equal(state.states.a, 'standby');
    manager.handleDesignation('b', 'a');
    assert.deepEqual(state.groups[0].members, ['b', 'a']);
  });

  it('removes a hidden participant and forgets visibility on departure', async function () {
    manager.handleDesignation('a', 'b');
    manager.setHidden('a', true);
    assert.deepEqual(state.groups[0].members, ['b']);
    manager.removeUser('a');
    assert.deepEqual(state.hidden, []);
    manager.handleSpeakingStateChange('a', true);
    assert.equal(state.states.a, 'conversation');
  });
});
