import { call, required, type ReferenceArgument, type ReferenceEntry } from './reference-types';

const position = required('position', 'whole number', 'leaderboard position, 1 is the leader');
const sector = required('sector', 'whole number', 'sector number, counting from 1');
const includePrevious = required(
  'includePrevious',
  'true or false',
  'if true, adds the times of the sectors before it',
);
const classIndex = required(
  'class',
  'whole number',
  'class number, from 1, in the order classes appear on the leaderboard',
);
const unused = required('unused', 'any value', 'any value; it is ignored');

const leaderboard = (
  name: string,
  args: readonly ReferenceArgument[],
  summary: string,
  words: string,
) => call('Leaderboard', name, args, summary, words);

const field = (name: string, summary: string, words: string) =>
  leaderboard(`driver${name}`, [position], summary, words);

const sectorField = (series: string, whose: string, words: string) =>
  leaderboard(
    `driversector${series}`,
    [position, sector, includePrevious],
    `Returns a sector time ${whose} for the car at a leaderboard position, as a duration.`,
    `sector split time opponent ${words}`,
  );

const car = 'the car at a leaderboard position';

export const leaderboardReferenceEntries: readonly ReferenceEntry[] = [
  field('available', `Returns true if data is available for ${car}.`, 'exists present connected'),
  field(
    'bestlap',
    `Returns the best lap time of ${car}, as a duration.`,
    'fastest lap time record',
  ),
  field('carclass', `Returns the class of ${car}.`, 'category class name'),
  field('carclasscolor', `Returns the class colour of ${car}.`, 'class colour color background'),
  field(
    'carclasstextcolor',
    `Returns the text colour for the class of ${car}.`,
    'class colour color foreground font',
  ),
  field('carname', `Returns the car model of ${car}.`, 'model vehicle'),
  field('carnumber', `Returns the car number of ${car}, as text.`, 'race number'),
  field(
    'category',
    `Returns the driver category of ${car}.`,
    'rating class platinum gold silver bronze',
  ),
  field('classposition', `Returns the position in its class of ${car}.`, 'class place rank'),
  field('currentlap', `Returns the number of the lap being driven by ${car}.`, 'lap count'),
  field(
    'currentlaphighprecision',
    `Returns the laps completed by ${car}, including the fraction of the current lap.`,
    'lap progress distance precise',
  ),
  field(
    'currentlaptime',
    `Returns the time spent so far on the current lap by ${car}, as a duration.`,
    'running lap time',
  ),
  field('currentsector', `Returns the sector ${car} is in, counting from 1.`, 'split location'),
  field(
    'deltatobest',
    `Returns the lap delta of ${car} against its own best lap, in seconds.`,
    'delta difference pace gap',
  ),
  field(
    'deltatoplayer',
    `Returns the lap delta of ${car} against your best lap, in seconds.`,
    'delta difference pace compare',
  ),
  field(
    'fronttyrecompound',
    `Returns the front tyre compound of ${car}.`,
    'tyre tire compound soft medium hard wet dry',
  ),
  field(
    'gaptoclassleader',
    `Returns the gap from ${car} to the leader of its class, in seconds.`,
    'gap interval class behind',
  ),
  field(
    'gaptoclassleadercombined',
    `Returns the gap from ${car} to the leader of your class, as text: \`+N laps\` if laps behind, otherwise seconds with two decimals.`,
    'gap interval class behind laps',
  ),
  field(
    'gaptoleader',
    `Returns the gap from ${car} to the overall leader, in seconds.`,
    'gap interval behind',
  ),
  field(
    'gaptoleadercombined',
    `Returns the gap from ${car} to the overall leader, as text: \`+N laps\` if laps behind, otherwise seconds with two decimals.`,
    'gap interval behind laps',
  ),
  field(
    'gaptoplayer',
    `Returns the race gap between you and ${car}, in seconds.`,
    'gap interval ahead behind opponent',
  ),
  field('id', `Returns the identifier of ${car}.`, 'identifier unique key'),
  field('iracingirating', `Returns the iRating of the driver of ${car}.`, 'iracing rating skill'),
  field('iscarinpit', `Returns true if ${car} is in its pit box.`, 'pit stop box stall'),
  field('iscarinpitlane', `Returns true if ${car} is in the pit lane.`, 'pit stop lane'),
  field('iscaringarage', `Returns true if ${car} is in the garage.`, 'garage pit'),
  field('isplayer', `Returns true if ${car} is your own.`, 'me own player'),
  field(
    'lapsdonesincelastpitout',
    `Returns the laps driven since leaving the pits by ${car}.`,
    'stint tyre tire age pit',
  ),
  field(
    'lapstoclassleader',
    `Returns how many laps ${car} is behind the leader of your class.`,
    'lapped laps class gap',
  ),
  field(
    'lapstoleader',
    `Returns how many laps ${car} is behind the overall leader.`,
    'lapped laps gap',
  ),
  field('lastlap', `Returns the last lap time of ${car}, as a duration.`, 'previous lap time'),
  field(
    'licencestring',
    `Returns the licence of the driver of ${car}, as text.`,
    'license licence safety rating iracing',
  ),
  field('name', `Returns the driver name of ${car}.`, 'driver opponent full name'),
  field('pitcount', `Returns the number of pit stops of ${car}.`, 'pit stops count'),
  field(
    'pitlastduration',
    `Returns how long the last pit stop of ${car} took, as a duration.`,
    'pit stop time',
  ),
  field('position', `Returns the race position of ${car}.`, 'place rank standing'),
  field(
    'positiongain',
    `Returns the number of places gained by ${car}.`,
    'positions gained lost overtakes',
  ),
  field(
    'positiongainclass',
    `Returns the number of places gained in its class by ${car}.`,
    'positions gained lost overtakes class',
  ),
  field(
    'relativedistancetoplayer',
    `Returns the distance on track between you and ${car}, in metres.`,
    'distance relative near traffic',
  ),
  field(
    'relativegaptoplayer',
    `Returns the time gap on track between you and ${car}, in seconds.`,
    'relative gap near traffic',
  ),
  field('shortname', `Returns the shortened driver name of ${car}.`, 'driver short name initials'),
  field('teamname', `Returns the team name of ${car}.`, 'team entrant'),
  field(
    'trackpositionpercent',
    `Returns how far round the lap ${car} is, from 0 to 1.`,
    'track position map progress percentage',
  ),

  sectorField('currentlap', 'of the current lap', 'current'),
  sectorField('lastlap', 'of the last lap', 'previous'),
  sectorField('best', 'from the best times of each sector', 'fastest personal best'),
  sectorField('bestlap', 'of the best lap', 'fastest lap'),

  leaderboard(
    'bestsectortime',
    [sector, includePrevious],
    'Returns the fastest time set by any car in a sector, as a duration.',
    'sector split session best purple',
  ),
  leaderboard(
    'currentlapgetsectortime',
    [sector, includePrevious],
    'Returns your sector time on the current lap, as a duration.',
    'sector split my current',
  ),
  leaderboard(
    'drivergamespecificdata',
    [
      position,
      required('key', 'text', 'name of the value, upper and lower case counted as different'),
    ],
    `Returns a value that only some games provide for ${car}.`,
    'game specific extra raw data',
  ),
  leaderboard(
    'getbestlapopponentleaderboardposition',
    [unused],
    'Returns the leaderboard position of the car with the fastest lap.',
    'fastest lap who',
  ),
  leaderboard(
    'getbestlapopponentleaderboardposition_playerclassonly',
    [unused],
    'Returns the leaderboard position of the car with the fastest lap in your class.',
    'fastest lap who class',
  ),
  leaderboard(
    'getbestsplitleaderboardposition',
    [sector],
    'Returns the leaderboard position of the car with the fastest time in a sector.',
    'sector split fastest who',
  ),
  leaderboard(
    'getbestsplitleaderboardposition_playerclassonly',
    [sector],
    'Returns the leaderboard position of the car with the fastest time in a sector, within your class.',
    'sector split fastest who class',
  ),
  leaderboard(
    'getbestsplittime',
    [sector],
    'Returns the fastest time set by any car in a sector, as a duration.',
    'sector split fastest best',
  ),
  leaderboard(
    'getbestsplittime_playerclassonly',
    [sector],
    'Returns the fastest time set in a sector by a car of your class, as a duration.',
    'sector split fastest best class',
  ),
  leaderboard(
    'getleaderboardcarclasscolor',
    [classIndex],
    'Returns the colour of a car class.',
    'class colour color',
  ),
  leaderboard(
    'getleaderboardcarclasscount',
    [],
    'Returns the number of car classes.',
    'class count multiclass',
  ),
  leaderboard(
    'getleaderboardcarclassname',
    [classIndex],
    'Returns the name of a car class.',
    'class name multiclass',
  ),
  leaderboard(
    'getleaderboardcarclassopponentscount',
    [classIndex],
    'Returns the number of cars in a class, yours included.',
    'class size drivers count',
  ),
  leaderboard(
    'getleaderboardcarclasstextcolor',
    [classIndex],
    'Returns the text colour of a car class.',
    'class colour color font',
  ),
  leaderboard(
    'getopponentleaderboardposition_aheadbehind',
    [
      required(
        'offset',
        'whole number',
        'places from you: -1 is the car ahead, 1 the car behind, 0 you',
      ),
    ],
    'Returns the leaderboard position of a car ahead of or behind you in the standings.',
    'ahead behind next previous rival opponent',
  ),
  leaderboard(
    'getopponentleaderboardposition_aheadbehind_playerclassonly',
    [
      required(
        'offset',
        'whole number',
        'places from you in your class: -1 is ahead, 1 behind, 0 you',
      ),
    ],
    'Returns the leaderboard position of a car of your class ahead of or behind you in the standings.',
    'ahead behind next previous rival opponent class',
  ),
  leaderboard(
    'getopponentleaderboardposition_playerclassonly',
    [required('position', 'whole number', 'position in your class, 1 is the class leader')],
    'Returns the overall leaderboard position of the car at a position in your class.',
    'class leader position convert',
  ),
  leaderboard(
    'getplayerleaderboardposition',
    [],
    'Returns your leaderboard position.',
    'me my player own place',
  ),
  leaderboard('isplayer', [position], `Returns true if ${car} is your own.`, 'me own player'),
  leaderboard(
    'lastlapgetsectortime',
    [sector, includePrevious],
    'Returns your sector time on the last lap, as a duration.',
    'sector split my previous',
  ),
  leaderboard(
    'sessionbestlapgetsectortime',
    [sector, includePrevious],
    'Returns a sector time of the fastest lap of the session, as a duration.',
    'sector split session best lap',
  ),
];
