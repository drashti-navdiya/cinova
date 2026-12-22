import { getRoomById, getRoomMember } from '../services/roomService.js';
import {
  castPollVote,
  createRoomPoll,
  finalizePoll,
  getRoomPolls,
} from '../services/pollService.js';

const verifyAccess = async (roomId, userId) => {
  const room = await getRoomById(roomId);
  if (!room || room.status !== 'active') {
    return { error: 'Active room not found.', status: 404 };
  }
  const member = await getRoomMember(roomId, userId);
  if (!member || member.status !== 'active') {
    return { error: 'Only active room members can access room polls.', status: 403 };
  }
  return { room, member };
};

export const listRoomPolls = async (req, res) => {
  try {
    const roomId = Number(req.params.roomId);
    const access = await verifyAccess(roomId, req.user.id);
    if (access.error) {
      return res.status(access.status).json({ success: false, message: access.error });
    }
    const polls = await getRoomPolls(roomId, req.user.id, 20);
    return res.json({ success: true, polls });
  } catch (error) {
    console.error('[Polls] List error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load polls.' });
  }
};

export const createPoll = async (req, res) => {
  try {
    const roomId = Number(req.params.roomId);
    const access = await verifyAccess(roomId, req.user.id);
    if (access.error) {
      return res.status(access.status).json({ success: false, message: access.error });
    }

    const isHost =
      access.member.role === 'host' || Number(access.room.creator_id) === Number(req.user.id);
    if (access.room.visibility === 'public' && !isHost) {
      return res.status(403).json({
        success: false,
        message: 'Only the host can create polls in a Public Room.',
      });
    }

    const { question, options, durationSeconds = 60, pollType = 'general', autoPlayWinner = true } =
      req.body || {};

    const io = req.app.get('io');
    const poll = await createRoomPoll(io, {
      roomId,
      userId: req.user.id,
      userName: req.user.name,
      question,
      options,
      durationSeconds,
      pollType,
      autoPlayWinner,
    });

    return res.status(201).json({ success: true, poll });
  } catch (error) {
    const status = error.status || 500;
    return res.status(status).json({
      success: false,
      message: error.message || 'Failed to create poll.',
    });
  }
};

export const voteOnPoll = async (req, res) => {
  try {
    const roomId = Number(req.params.roomId);
    const pollId = Number(req.params.pollId);
    const optionId = Number(req.body?.optionId);

    if (!optionId || optionId <= 0) {
      return res.status(400).json({ success: false, message: 'A valid poll option is required.' });
    }

    const access = await verifyAccess(roomId, req.user.id);
    if (access.error) {
      return res.status(access.status).json({ success: false, message: access.error });
    }

    const io = req.app.get('io');
    const poll = await castPollVote(io, {
      roomId,
      pollId,
      optionId,
      userId: req.user.id,
    });

    return res.json({
      success: true,
      voteAction: poll.vote_action || 'voted',
      previousOptionId: poll.previous_option_id ?? null,
      poll,
    });
  } catch (error) {
    const status = error.status || 500;
    return res.status(status).json({
      success: false,
      message: error.message || 'Failed to cast vote.',
    });
  }
};

export const closePollEarly = async (req, res) => {
  try {
    const roomId = Number(req.params.roomId);
    const pollId = Number(req.params.pollId);

    const access = await verifyAccess(roomId, req.user.id);
    if (access.error) {
      return res.status(access.status).json({ success: false, message: access.error });
    }

    const io = req.app.get('io');
    const result = await finalizePoll(io, pollId, {
      reason: 'closed_by_host',
      actorName: req.user.name,
    });

    if (!result) {
      return res.status(409).json({ success: false, message: 'Poll is already closed.' });
    }

    return res.json({ success: true, ...result });
  } catch (error) {
    console.error('[Polls] Close error:', error);
    return res.status(500).json({ success: false, message: 'Failed to close poll.' });
  }
};
