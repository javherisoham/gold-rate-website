// The capital of every state and union territory. A brand's city is matched to the
// capital, the state, or one of the other spellings.
export const CITIES = [
  ['Port Blair', 'Andaman and Nicobar Islands', 'Sri Vijaya Puram'],
  ['Amaravati', 'Andhra Pradesh'], ['Itanagar', 'Arunachal Pradesh'], ['Dispur', 'Assam', 'Guwahati'],
  ['Patna', 'Bihar'], ['Chandigarh', 'Chandigarh'], ['Raipur', 'Chhattisgarh'],
  ['Daman', 'Dadra and Nagar Haveli and Daman and Diu'], ['New Delhi', 'Delhi', 'NCR'], ['Panaji', 'Goa'],
  ['Gandhinagar', 'Gujarat'], ['Chandigarh', 'Haryana'], ['Shimla', 'Himachal Pradesh'],
  ['Srinagar', 'Jammu and Kashmir', 'Jammu'], ['Ranchi', 'Jharkhand'], ['Bengaluru', 'Karnataka', 'Bangalore'],
  ['Thiruvananthapuram', 'Kerala', 'Trivandrum'], ['Leh', 'Ladakh'], ['Kavaratti', 'Lakshadweep'],
  ['Bhopal', 'Madhya Pradesh'], ['Mumbai', 'Maharashtra'], ['Imphal', 'Manipur'], ['Shillong', 'Meghalaya'],
  ['Aizawl', 'Mizoram'], ['Kohima', 'Nagaland'], ['Bhubaneswar', 'Odisha', 'Orissa'],
  ['Puducherry', 'Puducherry', 'Pondicherry'], ['Chandigarh', 'Punjab'], ['Jaipur', 'Rajasthan'],
  ['Gangtok', 'Sikkim'], ['Chennai', 'Tamil Nadu'], ['Hyderabad', 'Telangana'], ['Agartala', 'Tripura'],
  ['Lucknow', 'Uttar Pradesh'], ['Dehradun', 'Uttarakhand'], ['Kolkata', 'West Bengal'],
].map(([capital, state, ...also]) => ({ capital, state, also, id: state.toLowerCase().replace(/[^a-z]+/g, '-') }))
  .sort((a, b) => a.capital.localeCompare(b.capital) || a.state.localeCompare(b.state));
