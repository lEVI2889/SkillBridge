const express = require('express');
const jwt = require('jsonwebtoken');
const { getJwtSecret, isDevAuthEnabled } = require('../middleware/auth');

const router = express.Router();

const DEV_PERSONAS = [
  {
    id: '640000000000000000000001',
    role: 'recruiter',
    name: 'Abu Musa Rohan (Recruiter)',
    email: 'rohan.recruiter@skillbridge.local',
    company: 'Dhaka Tech Labs',
  },
  {
    id: '640000000000000000000002',
    role: 'recruiter',
    name: 'Nadia Karim (Other Recruiter)',
    email: 'nadia.recruiter@skillbridge.local',
    company: 'Sylhet CloudWorks',
  },
  {
    id: '640000000000000000000003',
    role: 'learner',
    name: 'Arif Hasan (Learner)',
    email: 'arif.learner@skillbridge.local',
    company: '',
  },
  {
    id: '640000000000000000000004',
    role: 'learner',
    name: 'Nusrat Jahan (Learner)',
    email: 'nusrat.learner@skillbridge.local',
    company: '',
  },
  {
    id: '640000000000000000000005',
    role: 'instructor',
    name: 'Farhan Chowdhury (Instructor)',
    email: 'farhan.instructor@skillbridge.local',
    company: 'SkillBridge Faculty',
  },
  {
    id: '640000000000000000000006',
    role: 'admin',
    name: 'Samira Tasnim (Admin)',
    email: 'samira.admin@skillbridge.local',
    company: 'SkillBridge Administration',
  },
];

function guardDevAuth(req, res, next) {
  if (!isDevAuthEnabled()) {
    return res.status(404).json({ message: 'Not found.' });
  }
  return next();
}

router.get('/dev-personas', guardDevAuth, (req, res) => {
  res.json({ personas: DEV_PERSONAS });
});

router.post('/dev-login', guardDevAuth, (req, res) => {
  const { personaId } = req.body || {};
  const persona = DEV_PERSONAS.find((p) => p.id === personaId) || DEV_PERSONAS[0];

  const user = {
    id: persona.id,
    role: persona.role,
    name: persona.name,
    email: persona.email,
  };

  const token = jwt.sign(user, getJwtSecret(), { expiresIn: '12h' });
  res.json({ token, user });
});

module.exports = router;
module.exports.DEV_PERSONAS = DEV_PERSONAS;
